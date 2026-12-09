import os from 'os';
import { dbEngine } from '../database/sqlite.js';
import { dateUtils } from '../utils/dateUtils.js';
import { SALE_PREDICATE, OPEN_BILL_PREDICATE, REFUND_PREDICATE } from '../utils/saleScope.js';

class CloudSalesSyncService {
  constructor() {
    this._debounceTimer = null;
    this._interval = null;
    this._inFlight = false;
    this._backfilledDates = new Set();
  }

  _getTargetConfig() {
    const url = String(process.env.CLOUD_SALES_SYNC_URL || '').trim();
    const secret = String(process.env.CLOUD_SYNC_SECRET || 'Azan@181314Sync2026').trim();
    const deviceId = String(process.env.CLOUD_DEVICE_ID || os.hostname() || 'primary').trim();
    const deviceName = String(process.env.CLOUD_DEVICE_NAME || `${os.hostname()} POS` || 'Main Counter').trim();
    return { url, secret, deviceId, deviceName };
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
    if (!url || !dbEngine.db || this._inFlight) return false;

    this._inFlight = true;
    try {
      const payload = this.buildDailyPayload(businessDate);
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-sync-secret': secret
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(8000)
      });
      return res.ok;
    } catch {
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
      .filter((d) => !this._backfilledDates.has(d));
  }

  async syncBackfill(lookbackDays = 30) {
    const { url } = this._getTargetConfig();
    if (!url || !dbEngine.db) return;

    const pendingDates = this.getBackfillDates(lookbackDays);
    for (const pastDate of pendingDates) {
      const ok = await this.syncNow(pastDate);
      if (!ok) {
        // Stop early if offline/unreachable; next periodic sync will retry remaining dates
        break;
      }
      this._backfilledDates.add(pastDate);
    }
  }

  async _runFullSyncCycle() {
    const todayOk = await this.syncNow();
    if (todayOk) {
      await this.syncBackfill(30);
    }
  }

  scheduleSync(delayMs = 1500) {
    const { url } = this._getTargetConfig();
    if (!url) return;
    if (this._debounceTimer) clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => {
      this._debounceTimer = null;
      void this.syncNow();
    }, delayMs);
  }

  startPeriodicSync(intervalMs = 120000) {
    const { url } = this._getTargetConfig();
    if (!url) return;
    if (this._interval) clearInterval(this._interval);
    setTimeout(() => { void this._runFullSyncCycle(); }, 4000);
    this._interval = setInterval(() => {
      void this._runFullSyncCycle();
    }, intervalMs);
  }
}

export const cloudSalesSyncService = new CloudSalesSyncService();
