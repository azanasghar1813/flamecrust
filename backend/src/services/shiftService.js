import { dbEngine } from '../database/sqlite.js';
import { activityLogService } from './activityLogService.js';
import { cashierSessionRepository } from '../repositories/cashierSessionRepository.js';
import { cloudSalesSyncService } from './cloudSalesSyncService.js';

const toUtcIso = (sqliteTs) => {
  if (!sqliteTs) return null;
  const s = String(sqliteTs).trim();
  if (s.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(s)) return s;
  return s.replace(' ', 'T') + 'Z';
};

class ShiftService {
  startShift(userId, openingFloat, terminalId = 'Main Till #1') {
    const activeSession = cashierSessionRepository.findOpenBranchSession();

    if (activeSession) {
      throw new Error('Branch already has an open shift.');
    }

    const numericFloat = Math.max(0, Number(openingFloat) || 0);
    const sessionId = `SH-${Date.now().toString().slice(-6)}`;

    dbEngine.prepare(`
      INSERT INTO cashier_sessions (id, user_id, terminal_id, opening_float, status)
      VALUES (?, ?, ?, ?, 'OPEN')
    `).run(sessionId, userId, terminalId, numericFloat);

    activityLogService.logActivity(userId, 'SHIFT_STARTED', 'SESSION', sessionId, { openingFloat: numericFloat, terminalId });
    cloudSalesSyncService.scheduleSync();

    return this.getActiveShift(userId);
  }

  updateOpeningFloat(sessionId, openingFloat, userId) {
    const session = cashierSessionRepository.findById(sessionId);
    if (!session || session.status !== 'OPEN') {
      throw new Error('Open shift not found.');
    }
    const numericFloat = Math.max(0, Number(openingFloat) || 0);
    cashierSessionRepository.updateOpeningFloat(sessionId, numericFloat);
    activityLogService.logActivity(userId, 'SHIFT_FLOAT_UPDATED', 'SESSION', sessionId, { openingFloat: numericFloat });
    cloudSalesSyncService.scheduleSync();
    return this.getActiveShift(userId);
  }

  getActiveShift(_userId) {
    const session = cashierSessionRepository.findOpenBranchSession();
    if (!session) return null;

    return this.enrichShiftData(session);
  }

  addCashDrop(sessionId, userId, amount, reason, destination) {
    const dropId = `CD-${Date.now().toString().slice(-6)}`;
    dbEngine.prepare(`
      INSERT INTO cash_drops (id, session_id, amount, reason, destination)
      VALUES (?, ?, ?, ?, ?)
    `).run(dropId, sessionId, amount, reason, destination);

    activityLogService.logActivity(userId, 'CASH_DROP', 'SESSION', sessionId, { amount, reason, destination });

    return dropId;
  }

  addPaidOut(sessionId, userId, amount, purpose, approvedBy) {
    const poId = `PO-${Date.now().toString().slice(-6)}`;
    dbEngine.prepare(`
      INSERT INTO paid_outs (id, session_id, amount, purpose, approved_by)
      VALUES (?, ?, ?, ?, ?)
    `).run(poId, sessionId, amount, purpose, approvedBy);

    activityLogService.logActivity(userId, 'PAID_OUT', 'SESSION', sessionId, { amount, purpose, approvedBy });

    return poId;
  }

  closeShift(sessionId, userId, countedCash, discrepancyNotes) {
    const session = cashierSessionRepository.findById(sessionId);
    if (!session || session.status === 'CLOSED') {
      throw new Error('Shift not found or already closed.');
    }

    const enriched = this.enrichShiftData(session);
    const expectedCash = enriched.expectedCash;
    const difference = countedCash - expectedCash;

    dbEngine.prepare(`
      UPDATE cashier_sessions
      SET closed_at = CURRENT_TIMESTAMP,
          status = 'CLOSED',
          actual_cash = ?,
          expected_cash = ?,
          difference = ?,
          notes = ?
      WHERE id = ?
    `).run(countedCash, expectedCash, difference, discrepancyNotes, sessionId);

    activityLogService.logActivity(userId, 'SHIFT_CLOSED', 'SESSION', sessionId, { countedCash, expectedCash, difference });
    cloudSalesSyncService.scheduleSync();

    return this.getShiftHistory();
  }

  getShiftHistory(sessionId = null) {
    let query = `
      SELECT cs.*, u.first_name, u.last_name, u.username
      FROM cashier_sessions cs
      LEFT JOIN users u ON cs.user_id = u.id
      WHERE cs.status = 'CLOSED'
        AND cs.id != '00000000-0000-4000-a000-000000000002'
        AND COALESCE(cs.terminal_id, '') != 'NO_SHIFT_MODE'
    `;
    const params = [];

    if (sessionId) {
      query += ` AND cs.id = ?`;
      params.push(sessionId);
    }

    query += ` ORDER BY cs.closed_at DESC LIMIT 50`;

    const history = dbEngine.prepare(query).all(...params);

    return history.map(h => {
      const name = `${h.first_name || ''} ${h.last_name || ''}`.trim() || h.username || h.user_id;
      return {
        id: h.id,
        date: toUtcIso(h.opened_at),
        cashier: name,
        till: h.terminal_id || 'Main Till #1',
        openingFloat: h.opening_float,
        expectedCash: h.expected_cash || 0,
        actualCash: h.actual_cash || 0,
        difference: h.difference || 0,
        shiftTime: toUtcIso(h.closed_at) || 'Unknown',
        status: (h.difference || 0) === 0 ? 'Balanced' : 'Discrepancy'
      };
    });
  }

  enrichShiftData(session) {
    const owner = dbEngine.prepare('SELECT first_name, last_name, username FROM users WHERE id = ?').get(session.user_id);
    const cashierName = owner
      ? (`${owner.first_name || ''} ${owner.last_name || ''}`.trim() || owner.username || 'Cashier')
      : 'Cashier';

    const cashDrops = dbEngine.prepare('SELECT * FROM cash_drops WHERE session_id = ? ORDER BY created_at DESC').all(session.id);
    const paidOuts = dbEngine.prepare('SELECT * FROM paid_outs WHERE session_id = ? ORDER BY created_at DESC').all(session.id);

    const orders = dbEngine.prepare(`
      SELECT o.*, u.first_name AS c_first, u.last_name AS c_last, u.username AS c_user
      FROM orders o
      LEFT JOIN users u ON u.id = o.cashier_user_id
      WHERE o.created_at >= ?
        AND (o.created_at <= ? OR ? IS NULL)
        AND o.lifecycle_state NOT IN ('DRAFT', 'HELD')
      ORDER BY o.created_at DESC
    `).all(session.opened_at, session.closed_at, session.closed_at);

    const payments = dbEngine.prepare(`
      SELECT op.* FROM order_payments op
      JOIN orders o ON o.id = op.order_id
      WHERE o.created_at >= ?
        AND (o.created_at <= ? OR ? IS NULL)
        AND o.lifecycle_state NOT IN ('CANCELLED', 'REFUNDED', 'DRAFT', 'HELD')
        AND op.status IN ('COMPLETED', 'REFUNDED')
    `).all(session.opened_at, session.closed_at, session.closed_at);

    let cashSales = 0;
    let onlineSales = 0;
    let refunds = 0;
    let discounts = 0;
    let validOrdersCount = 0;

    orders.forEach(order => {
      const life = String(order.lifecycle_state || '').toUpperCase();
      const paid = String(order.payment_state || '').toUpperCase() === 'PAID';
      if (life === 'REFUNDED' || life === 'CANCELLED') {
        refunds += Number(order.grand_total) || 0;
        return;
      }
      const isSale = life === 'COMPLETED' || (life === 'ACTIVE' && paid);
      if (isSale) {
        validOrdersCount++;
        discounts += Number(order.discount_total) || 0;
      }
    });

    let cashRefunds = 0;
    const paymentBreakdown = {};
    const orderPaymentMethods = {};
    const ordersWithPayments = new Set();
    payments.forEach(payment => {
      const amount = Number(payment.amount) || 0;
      const method = String(payment.payment_method || 'CASH').toUpperCase();
      const status = String(payment.status || 'COMPLETED').toUpperCase();
      if (status === 'REFUNDED' && method === 'CASH') {
        cashRefunds += amount;
        return;
      }
      if (status !== 'COMPLETED') return;
      if (payment.order_id) ordersWithPayments.add(payment.order_id);
      paymentBreakdown[method] = (paymentBreakdown[method] || 0) + amount;
      if (payment.order_id) {
        orderPaymentMethods[payment.order_id] = orderPaymentMethods[payment.order_id]
          ? (orderPaymentMethods[payment.order_id].includes(method) ? orderPaymentMethods[payment.order_id] : `${orderPaymentMethods[payment.order_id]} + ${method}`)
          : method;
      }
      if (method === 'CASH') {
        cashSales += amount;
      } else {
        onlineSales += amount;
      }
    });

    // Include Completed (or Active+Paid) orders that have no order_payments rows yet
    // so Cashier shift sales match Dashboard & Reports.
    orders.forEach(order => {
      const life = String(order.lifecycle_state || '').toUpperCase();
      const paid = String(order.payment_state || '').toUpperCase() === 'PAID';
      const isSale = life === 'COMPLETED' || (life === 'ACTIVE' && paid);
      if (!isSale || ordersWithPayments.has(order.id)) return;
      const fallbackAmt = Number(order.grand_total) || 0;
      if (fallbackAmt > 0) {
        cashSales += fallbackAmt;
        paymentBreakdown['CASH'] = (paymentBreakdown['CASH'] || 0) + fallbackAmt;
      }
    });

    const totalCashDrops = cashDrops.reduce((acc, cd) => acc + (Number(cd.amount) || 0), 0);
    const totalPaidOuts = paidOuts.reduce((acc, po) => acc + (Number(po.amount) || 0), 0);
    const openingFloat = Number(session.opening_float || 0);
    const expectedCash = openingFloat + cashSales - cashRefunds - totalCashDrops - totalPaidOuts;

    // Build live shift activity feed from shift records (no activity_logs dependency)
    const shiftActivities = [
      {
        id: `open-${session.id}`,
        time: toUtcIso(session.opened_at),
        type: 'SHIFT_STARTED',
        description: `Branch opened by ${cashierName} with Opening Balance Rs. ${openingFloat.toLocaleString()}`,
        severity: 'success'
      },
      ...cashDrops.map(cd => ({
        id: cd.id,
        time: toUtcIso(cd.created_at),
        type: 'CASH_DROP',
        description: `Cash drop Rs. ${Number(cd.amount).toLocaleString()} to ${cd.destination || 'Safe'} (${cd.reason || 'Drop'})`,
        severity: 'info'
      })),
      ...paidOuts.map(po => ({
        id: po.id,
        time: toUtcIso(po.created_at),
        type: 'PAID_OUT',
        description: `Paid out Rs. ${Number(po.amount).toLocaleString()} for ${po.purpose}`,
        severity: 'warning'
      }))
    ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

    return {
      id: session.id,
      userId: session.user_id,
      cashierName,
      openedAt: toUtcIso(session.opened_at),
      openingFloat,
      terminalId: session.terminal_id,
      metrics: {
        cashSales,
        onlineSales,
        totalSales: cashSales + onlineSales,
        refunds,
        discounts,
        totalOrders: validOrdersCount,
        totalCashDrops,
        totalPaidOuts,
        paymentBreakdown
      },
      expectedCash,
      cashDrops: cashDrops.map(c => ({
        id: c.id,
        time: toUtcIso(c.created_at),
        amount: c.amount,
        reason: c.reason,
        destination: c.destination,
        printed: true
      })),
      paidOuts: paidOuts.map(p => ({
        id: p.id,
        time: toUtcIso(p.created_at),
        purpose: p.purpose,
        amount: p.amount,
        approvedBy: p.approved_by
      })),
      transactions: orders.slice(0, 50).map(o => ({
        time: toUtcIso(o.created_at),
        orderNo: o.order_number,
        customer: o.customer_name || 'Guest',
        paymentMethod: orderPaymentMethods[o.id] || o.payment_state || 'UNPAID',
        amount: o.grand_total,
        cashier: (`${o.c_first || ''} ${o.c_last || ''}`.trim() || o.c_user || cashierName),
        status: o.lifecycle_state
      })),
      shiftActivities
    };
  }
}

export const shiftService = new ShiftService();
