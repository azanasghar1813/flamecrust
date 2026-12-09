import os from 'os';
import crypto from 'crypto';
import { dbEngine } from '../database/sqlite.js';
import { dateUtils } from '../utils/dateUtils.js';
import { SALE_PREDICATE, OPEN_BILL_PREDICATE, REFUND_PREDICATE } from '../utils/saleScope.js';

const DEFAULT_CLOUD_SYNC_URL = 'https://flamecrust.corevex.tech/api/sync';

class CloudSalesSyncService {
  constructor() {
    this._debounceTimer = null;
    this._interval = null;
    this._inFlight = false;
    this._ordersInFlight = false;
    this._backfilledDates = new Set();
    this._skippedDates = new Set();
    this._todayDirty = true;
    this._lastTodaySyncDate = null;
    this._lastSuccessAt = null;
    this._lastSuccessDate = null;
    this._lastAttemptAt = null;
    this._lastAttemptStatus = 'IDLE';
    this._lastError = null;
    this._logTableReady = false;
  }

  _ensureLogTable() {
    if (this._logTableReady || !dbEngine.db) return;
    try {
      dbEngine.run(`
        CREATE TABLE IF NOT EXISTS pwa_sync_logs (
          id TEXT PRIMARY KEY,
          business_date TEXT NOT NULL,
          status TEXT NOT NULL,
          http_status INTEGER,
          error_message TEXT,
          total_sales REAL DEFAULT 0,
          total_orders INTEGER DEFAULT 0,
          duration_ms INTEGER DEFAULT 0,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `);
      dbEngine.run(`
        CREATE TABLE IF NOT EXISTS pwa_synced_orders_state (
          order_id TEXT PRIMARY KEY,
          synced_updated_at TEXT NOT NULL,
          synced_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
      `);
      this._logTableReady = true;
    } catch {
      // ignore if DB not ready
    }
  }

  _recordLog({ businessDate, status, httpStatus = null, errorMessage = null, totalSales = 0, totalOrders = 0, durationMs = 0 }) {
    this._ensureLogTable();
    const nowIso = new Date().toISOString();
    this._lastAttemptAt = nowIso;
    this._lastAttemptStatus = status;
    if (status === 'SUCCESS') {
      this._lastSuccessAt = nowIso;
      this._lastSuccessDate = businessDate;
      this._lastError = null;
    } else {
      this._lastError = errorMessage || 'Sync failed';
    }
    if (!this._logTableReady) return;
    try {
      dbEngine.run(
        `INSERT INTO pwa_sync_logs (id, business_date, status, http_status, error_message, total_sales, total_orders, duration_ms, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        businessDate,
        status,
        httpStatus,
        errorMessage,
        Number(totalSales || 0),
        Number(totalOrders || 0),
        Math.round(durationMs),
        nowIso
      );
      dbEngine.run(`
        DELETE FROM pwa_sync_logs
        WHERE id NOT IN (
          SELECT id FROM pwa_sync_logs ORDER BY created_at DESC LIMIT 60
        )
      `);
    } catch {
      // non-fatal
    }
  }

  _getTargetConfig() {
    const url = String(process.env.CLOUD_SALES_SYNC_URL || DEFAULT_CLOUD_SYNC_URL).trim();
    const ordersUrl = url
      ? url.replace(/\/api\/sync\/?$/i, '/api/sync-orders')
      : '';
    const secret = String(process.env.CLOUD_SYNC_SECRET || 'Azan@181314Sync2026').trim();
    const deviceId = String(process.env.CLOUD_DEVICE_ID || os.hostname() || 'primary').trim();
    const deviceName = String(process.env.CLOUD_DEVICE_NAME || `${os.hostname()} POS` || 'Main Counter').trim();
    return { url, ordersUrl, secret, deviceId, deviceName };
  }

  buildDailyPayload(businessDate = dateUtils.getBusinessDate()) {
    const { deviceId, deviceName } = this._getTargetConfig();

    const totalsRow = dbEngine.get(`
      SELECT
        COALESCE(SUM(o.grand_total), 0) AS total_sales,
        COUNT(o.id) AS total_orders
      FROM orders o
      WHERE o.business_date = ? AND ${SALE_PREDICATE}
    `, businessDate) || { total_sales: 0, total_orders: 0 };

    const byTypeRows = dbEngine.all(`
      SELECT
        UPPER(COALESCE(o.order_type, 'DINE_IN')) AS order_type,
        COALESCE(SUM(o.grand_total), 0) AS sales,
        COUNT(o.id) AS orders
      FROM orders o
      WHERE o.business_date = ? AND ${SALE_PREDICATE}
      GROUP BY UPPER(COALESCE(o.order_type, 'DINE_IN'))
    `, businessDate);

    let delivery_sales = 0;
    let delivery_orders = 0;
    let dine_in_sales = 0;
    let dine_in_orders = 0;
    let takeaway_sales = 0;
    let takeaway_orders = 0;

    for (const row of byTypeRows) {
      if (row.order_type === 'DELIVERY') {
        delivery_sales += Number(row.sales || 0);
        delivery_orders += Number(row.orders || 0);
      } else if (row.order_type === 'TAKEAWAY') {
        takeaway_sales += Number(row.sales || 0);
        takeaway_orders += Number(row.orders || 0);
      } else {
        dine_in_sales += Number(row.sales || 0);
        dine_in_orders += Number(row.orders || 0);
      }
    }

    const completedRow = dbEngine.get(`
      SELECT
        COALESCE(SUM(o.grand_total), 0) AS completed_sales,
        COUNT(o.id) AS completed_orders
      FROM orders o
      WHERE o.business_date = ? AND o.deleted_at IS NULL AND o.lifecycle_state = 'COMPLETED'
    `, businessDate) || { completed_sales: 0, completed_orders: 0 };

    const pendingRow = dbEngine.get(`
      SELECT
        COALESCE(SUM(o.grand_total), 0) AS pending_sales,
        COUNT(o.id) AS pending_orders
      FROM orders o
      WHERE o.business_date = ? AND ${OPEN_BILL_PREDICATE}
    `, businessDate) || { pending_sales: 0, pending_orders: 0 };

    const cancelledRow = dbEngine.get(`
      SELECT
        COALESCE(SUM(o.grand_total), 0) AS cancelled_sales,
        COUNT(o.id) AS cancelled_orders
      FROM orders o
      WHERE o.business_date = ? AND ${REFUND_PREDICATE}
    `, businessDate) || { cancelled_sales: 0, cancelled_orders: 0 };

    const expenseSummary = dbEngine.get(`
      SELECT
        COALESCE(SUM(amount), 0) AS daily_expenses,
        COUNT(id) AS expenses_count
      FROM expenses
      WHERE substr(expense_date, 1, 10) = ?
    `, businessDate) || { daily_expenses: 0, expenses_count: 0 };

    const expense_items = dbEngine.all(`
      SELECT category, amount, description
      FROM expenses
      WHERE substr(expense_date, 1, 10) = ?
      ORDER BY created_at DESC
      LIMIT 50
    `, businessDate);

    const today = dateUtils.getBusinessDate();
    let openingBalance = 0;
    let shiftOpen = false;

    if (businessDate === today) {
      const openShift = dbEngine.get(`
        SELECT opening_float
        FROM cashier_sessions
        WHERE status = 'OPEN'
        ORDER BY opened_at DESC
        LIMIT 1
      `);
      openingBalance = Number(openShift?.opening_float || 0);
      shiftOpen = Boolean(openShift);
    } else {
      const { start, end } = dateUtils.getBusinessDayBounds(businessDate);
      const dayShift = dbEngine.get(`
        SELECT opening_float
        FROM cashier_sessions
        WHERE datetime(opened_at) >= datetime(?)
          AND datetime(opened_at) < datetime(?)
        ORDER BY opened_at DESC
        LIMIT 1
      `, start.toISOString(), end.toISOString());
      openingBalance = Number(dayShift?.opening_float || 0);
      shiftOpen = false;
    }

    return {
      business_date: businessDate,
      device_id: deviceId,
      device_name: deviceName,
      total_sales: Number(totalsRow.total_sales || 0),
      total_orders: Number(totalsRow.total_orders || 0),
      delivery_sales,
      delivery_orders,
      dine_in_sales,
      dine_in_orders,
      takeaway_sales,
      takeaway_orders,
      completed_sales: Number(completedRow.completed_sales || 0),
      completed_orders: Number(completedRow.completed_orders || 0),
      pending_sales: Number(pendingRow.pending_sales || 0),
      pending_orders: Number(pendingRow.pending_orders || 0),
      cancelled_sales: Number(cancelledRow.cancelled_sales || 0),
      cancelled_orders: Number(cancelledRow.cancelled_orders || 0),
      daily_expenses: Number(expenseSummary.daily_expenses || 0),
      expenses_count: Number(expenseSummary.expenses_count || 0),
      opening_balance: openingBalance,
      shift_open: shiftOpen,
      expense_items
    };
  }

  async syncNow(businessDate = dateUtils.getBusinessDate()) {
    const { url, secret } = this._getTargetConfig();
    if (!dbEngine.db || this._inFlight) return false;
    if (!url) {
      this._recordLog({
        businessDate,
        status: 'FAILED',
        errorMessage: 'CLOUD_SALES_SYNC_URL is not configured'
      });
      return false;
    }

    this._inFlight = true;
    const started = Date.now();
    let payload = null;
    try {
      payload = this.buildDailyPayload(businessDate);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-sync-secret': secret
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000)
      });
      const durationMs = Date.now() - started;
      if (!res.ok) {
        let detail = '';
        try {
          const body = await res.json();
          detail = body?.error || body?.message || '';
        } catch {
          // ignore
        }
        const msg = detail ? `HTTP ${res.status}: ${detail}` : `HTTP ${res.status} ${res.statusText || 'Error'}`;
        this._recordLog({
          businessDate,
          status: 'FAILED',
          httpStatus: res.status,
          errorMessage: msg,
          totalSales: payload.total_sales,
          totalOrders: payload.total_orders,
          durationMs
        });
        return false;
      }

      if (businessDate === dateUtils.getBusinessDate()) {
        this._todayDirty = false;
        this._lastTodaySyncDate = businessDate;
      }
      this._skippedDates.delete(businessDate);
      this._recordLog({
        businessDate,
        status: 'SUCCESS',
        httpStatus: res.status,
        totalSales: payload.total_sales,
        totalOrders: payload.total_orders,
        durationMs
      });
      return true;
    } catch (err) {
      const durationMs = Date.now() - started;
      const code = err?.cause?.code || err?.name || '';
      let msg = err?.message || 'Network error';
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        msg = 'Request timed out (8s) — check internet connection';
      } else if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
        msg = 'No internet / DNS lookup failed';
      } else if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
        msg = `Connection error (${code})`;
      } else if (code) {
        msg = `${msg} (${code})`;
      }
      this._recordLog({
        businessDate,
        status: 'FAILED',
        errorMessage: msg,
        totalSales: payload?.total_sales || 0,
        totalOrders: payload?.total_orders || 0,
        durationMs
      });
      return false;
    } finally {
      this._inFlight = false;
    }
  }

  getBackfillDates(lookbackDays = 30) {
    if (!dbEngine.db) return [];
    const today = dateUtils.getBusinessDate();
    const cutoff = dateUtils.addBusinessDays(today, -(Math.max(1, lookbackDays) - 1));
    const rows = dbEngine.all(`
      SELECT DISTINCT d AS business_date FROM (
        SELECT business_date AS d
        FROM orders
        WHERE business_date IS NOT NULL
          AND business_date >= ?
          AND business_date < ?
          AND deleted_at IS NULL
        UNION
        SELECT substr(expense_date, 1, 10) AS d
        FROM expenses
        WHERE expense_date IS NOT NULL
          AND substr(expense_date, 1, 10) >= ?
          AND substr(expense_date, 1, 10) < ?
      )
      WHERE d GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
      ORDER BY business_date DESC
    `, cutoff, today, cutoff, today);

    return rows
      .map((r) => String(r.business_date))
      .filter((d) => !this._backfilledDates.has(d) && !this._skippedDates.has(d));
  }

  async syncBackfill(lookbackDays = 30) {
    const { url } = this._getTargetConfig();
    if (!url || !dbEngine.db) return [];

    const synced = [];
    const pendingDates = this.getBackfillDates(lookbackDays);
    for (const pastDate of pendingDates) {
      const ok = await this.syncNow(pastDate);
      if (!ok) {
        // Stop early if offline/unreachable; next periodic sync will retry remaining dates
        break;
      }
      this._backfilledDates.add(pastDate);
      synced.push(pastDate);
    }
    return synced;
  }

  async _runFullSyncCycle({ force = false } = {}) {
    const today = dateUtils.getBusinessDate();
    const shouldSyncToday = force || this._todayDirty || this._lastTodaySyncDate !== today;
    const todayOk = shouldSyncToday ? await this.syncNow() : true;
    const backfilled = todayOk ? await this.syncBackfill(30) : [];
    const ordersSynced = todayOk ? await this.syncPendingOrders({ batchSize: 25, maxBatches: 20 }) : 0;
    return { todayOk, backfilled, ordersSynced };
  }

  _buildOrderCloudPayload(o) {
    const { deviceId, deviceName } = this._getTargetConfig();
    const items = dbEngine.all(`
      SELECT
        oi.product_name_snapshot AS name,
        oi.quantity AS qty,
        oi.final_unit_price AS unit_price,
        oi.total_amount AS total,
        oi.notes AS notes,
        GROUP_CONCAT(oiv.variant_name_snapshot, ', ') AS variant
      FROM order_items oi
      LEFT JOIN order_item_variants oiv ON oiv.order_item_id = oi.id
      WHERE oi.order_id = ? AND oi.deleted_at IS NULL
      GROUP BY oi.id
      ORDER BY oi.created_at ASC
    `, o.id).map((it) => ({
      name: it.name,
      variant: it.variant || null,
      qty: Number(it.qty || 1),
      unit_price: Number(it.unit_price || 0),
      total: Number(it.total || 0),
      notes: it.notes || null
    }));

    const paymentRow = dbEngine.get(`
      SELECT payment_method_label, payment_method
      FROM order_payments
      WHERE order_id = ? AND deleted_at IS NULL AND voided_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1
    `, o.id);

    const auditRows = dbEngine.all(`
      SELECT
        a.action AS action,
        a.reason AS reason,
        a.old_value AS old_value,
        a.new_value AS new_value,
        a.created_at AS created_at,
        u.username AS user_name
      FROM order_audit_trail a
      LEFT JOIN users u ON u.id = a.user_id
      WHERE a.order_id = ?
      ORDER BY a.created_at DESC
      LIMIT 25
    `, o.id);

    const editHistory = auditRows.map((a) => ({
      action: a.action,
      user: a.user_name || 'Staff',
      reason: a.reason || null,
      old_value: a.old_value || null,
      new_value: a.new_value || null,
      at: a.created_at
    }));

    const isEdited = editHistory.some((e) =>
      /EDIT|MODIFY|UPDATE|ITEM|DISCOUNT|CANCEL|VOID|REFUND/i.test(String(e.action || ''))
    );

    const customerName = [o.customer_first_name, o.customer_last_name]
      .filter(Boolean)
      .join(' ')
      .trim() || null;

    return {
      order_id: o.id,
      order_number: o.order_number,
      business_date: o.business_date,
      device_id: deviceId,
      device_name: deviceName,
      order_type: o.order_type || 'DINE_IN',
      lifecycle_state: o.lifecycle_state || 'ACTIVE',
      payment_state: o.payment_state || 'UNPAID',
      payment_method: paymentRow?.payment_method_label || paymentRow?.payment_method || null,
      customer_name: customerName,
      customer_phone: o.customer_phone || null,
      delivery_address: o.customer_address || null,
      table_name: o.table_name || null,
      waiter_name: o.waiter_name_snapshot || null,
      rider_name: o.rider_name_snapshot || null,
      cashier_name: o.cashier_name || null,
      subtotal: Number(o.subtotal || 0),
      discount_total: Number(o.discount_total || 0),
      service_charge: Number(o.service_charge || 0),
      delivery_fee: Number(o.delivery_fee || 0),
      tax_total: Number(o.tax_total || 0),
      grand_total: Number(o.grand_total || 0),
      paid_total: Number(o.paid_total || 0),
      is_edited: isEdited,
      items,
      edit_history: editHistory,
      created_at: o.created_at,
      updated_at: o.updated_at || o.created_at
    };
  }

  getPendingOrdersCount(lookbackDays = 30) {
    this._ensureLogTable();
    if (!dbEngine.db || !this._logTableReady) return 0;
    const today = dateUtils.getBusinessDate();
    const cutoff = dateUtils.addBusinessDays(today, -(Math.max(1, lookbackDays) - 1));
    const row = dbEngine.get(`
      SELECT COUNT(*) AS cnt
      FROM orders o
      LEFT JOIN pwa_synced_orders_state s ON s.order_id = o.id
      WHERE o.deleted_at IS NULL
        AND o.business_date >= ?
        AND (s.order_id IS NULL OR COALESCE(o.updated_at, o.created_at) != s.synced_updated_at)
    `, cutoff);
    return Number(row?.cnt || 0);
  }

  async syncPendingOrders({ batchSize = 25, maxBatches = 10, lookbackDays = 30 } = {}) {
    this._ensureLogTable();
    const { ordersUrl, secret } = this._getTargetConfig();
    if (!ordersUrl || !dbEngine.db || !this._logTableReady || this._ordersInFlight) return 0;

    this._ordersInFlight = true;
    let totalSynced = 0;
    try {
      const today = dateUtils.getBusinessDate();
      const cutoff = dateUtils.addBusinessDays(today, -(Math.max(1, lookbackDays) - 1));

      for (let b = 0; b < maxBatches; b++) {
        const rows = dbEngine.all(`
          SELECT
            o.*,
            c.first_name AS customer_first_name,
            c.last_name AS customer_last_name,
            c.phone AS customer_phone,
            c.address AS customer_address,
            t.name AS table_name,
            u.username AS cashier_name
          FROM orders o
          LEFT JOIN pwa_synced_orders_state s ON s.order_id = o.id
          LEFT JOIN customers c ON c.id = o.customer_id
          LEFT JOIN tables t ON t.id = o.table_id
          LEFT JOIN users u ON u.id = o.cashier_user_id
          WHERE o.deleted_at IS NULL
            AND o.business_date >= ?
            AND (s.order_id IS NULL OR COALESCE(o.updated_at, o.created_at) != s.synced_updated_at)
          ORDER BY o.business_date DESC, o.created_at DESC
          LIMIT ?
        `, cutoff, batchSize);

        if (!rows || rows.length === 0) break;

        const payloadOrders = rows.map((r) => this._buildOrderCloudPayload(r));
        const res = await fetch(ordersUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-sync-secret': secret
          },
          body: JSON.stringify({ orders: payloadOrders }),
          signal: AbortSignal.timeout(10000)
        });

        if (!res.ok) {
          break;
        }

        const markStmt = dbEngine.prepare(`
          INSERT INTO pwa_synced_orders_state (order_id, synced_updated_at, synced_at)
          VALUES (?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(order_id) DO UPDATE SET
            synced_updated_at = excluded.synced_updated_at,
            synced_at = CURRENT_TIMESTAMP
        `);
        dbEngine.transaction(() => {
          for (const r of rows) {
            markStmt.run(r.id, String(r.updated_at || r.created_at || ''));
          }
        });

        totalSynced += rows.length;
        if (rows.length < batchSize) break;
        await new Promise((r) => setTimeout(r, 40));
      }
      return totalSynced;
    } catch {
      return totalSynced;
    } finally {
      this._ordersInFlight = false;
    }
  }

  getStatus() {
    this._ensureLogTable();
    const { url, deviceId, deviceName } = this._getTargetConfig();
    const today = dateUtils.getBusinessDate();

    let lastSuccessAt = this._lastSuccessAt;
    let lastSuccessDate = this._lastSuccessDate;
    let lastAttemptAt = this._lastAttemptAt;
    let lastAttemptStatus = this._lastAttemptStatus;
    let lastError = this._lastError;
    let recentLogs = [];

    if (this._logTableReady) {
      recentLogs = dbEngine.all(`
        SELECT id, business_date, status, http_status, error_message, total_sales, total_orders, duration_ms, created_at
        FROM pwa_sync_logs
        ORDER BY created_at DESC
        LIMIT 30
      `);
      if (!lastSuccessAt) {
        const lastOk = dbEngine.get(`SELECT business_date, created_at FROM pwa_sync_logs WHERE status = 'SUCCESS' ORDER BY created_at DESC LIMIT 1`);
        if (lastOk) {
          lastSuccessAt = lastOk.created_at;
          lastSuccessDate = lastOk.business_date;
        }
      }
      if (!lastAttemptAt && recentLogs.length > 0) {
        lastAttemptAt = recentLogs[0].created_at;
        lastAttemptStatus = recentLogs[0].status;
        lastError = recentLogs[0].status === 'FAILED' ? recentLogs[0].error_message : null;
      }
    }

    const pendingQueue = [];
    if (this._todayDirty) {
      const todaySummary = this.buildDailyPayload(today);
      pendingQueue.push({
        business_date: today,
        type: 'TODAY',
        total_sales: todaySummary.total_sales,
        total_orders: todaySummary.total_orders,
        daily_expenses: todaySummary.daily_expenses
      });
    }
    for (const d of this.getBackfillDates(30)) {
      const summary = this.buildDailyPayload(d);
      pendingQueue.push({
        business_date: d,
        type: 'BACKFILL',
        total_sales: summary.total_sales,
        total_orders: summary.total_orders,
        daily_expenses: summary.daily_expenses
      });
    }

    const pendingOrdersCount = this.getPendingOrdersCount(30);
    let syncedOrdersCount = 0;
    if (this._logTableReady) {
      const row = dbEngine.get(`SELECT COUNT(*) AS cnt FROM pwa_synced_orders_state`);
      syncedOrdersCount = Number(row?.cnt || 0);
    }

    return {
      configured: Boolean(url),
      targetUrl: url,
      deviceId,
      deviceName,
      inFlight: this._inFlight || this._ordersInFlight,
      todayDate: today,
      lastSuccessAt,
      lastSuccessDate,
      lastAttemptAt,
      lastAttemptStatus,
      lastError,
      pendingCount: pendingQueue.length,
      pendingQueue,
      pendingOrdersCount,
      syncedOrdersCount,
      backfilledCount: this._backfilledDates.size,
      recentLogs
    };
  }

  clearQueue() {
    this._ensureLogTable();
    for (const d of this.getBackfillDates(30)) {
      this._skippedDates.add(d);
    }
    this._todayDirty = false;
    this._lastError = null;
    if (this._logTableReady) {
      dbEngine.run(`DELETE FROM pwa_sync_logs`);
      const today = dateUtils.getBusinessDate();
      const cutoff = dateUtils.addBusinessDays(today, -29);
      dbEngine.run(`
        INSERT INTO pwa_synced_orders_state (order_id, synced_updated_at, synced_at)
        SELECT id, COALESCE(updated_at, created_at, ''), CURRENT_TIMESTAMP
        FROM orders
        WHERE deleted_at IS NULL AND business_date >= ?
        ON CONFLICT(order_id) DO UPDATE SET
          synced_updated_at = excluded.synced_updated_at,
          synced_at = CURRENT_TIMESTAMP
      `, cutoff);
    }
    return this.getStatus();
  }

  requeuePast30Days() {
    this._ensureLogTable();
    this._backfilledDates.clear();
    this._skippedDates.clear();
    this._todayDirty = true;
    if (this._logTableReady) {
      dbEngine.run(`DELETE FROM pwa_synced_orders_state`);
    }
    return this.getStatus();
  }

  scheduleSync(delayMs = 1500) {
    this._todayDirty = true;
    const { url } = this._getTargetConfig();
    if (!url) return;
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      void (async () => {
        const ok = await this.syncNow();
        if (ok) {
          await this.syncPendingOrders({ batchSize: 25, maxBatches: 2 });
        }
      })();
    }, delayMs);
  }

  startPeriodicSync(intervalMs = 300000) {
    const { url } = this._getTargetConfig();
    if (!url) return;
    if (this._interval) clearInterval(this._interval);
    setTimeout(() => { void this._runFullSyncCycle({ force: true }); }, 4000);
    this._interval = setInterval(() => {
      void this._runFullSyncCycle();
    }, intervalMs);
  }
}

export const cloudSalesSyncService = new CloudSalesSyncService();
