import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SYNC_SECRET = process.env.SYNC_SECRET || 'Azan@181314Sync2026';

const supabase = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export default async function handler(req, res) {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-sync-secret');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  try {
    const incomingSecret = req.headers['x-sync-secret'] || req.body?.secret;
    if (incomingSecret !== SYNC_SECRET) {
      return res.status(401).json({ error: 'Unauthorized: Invalid sync secret' });
    }

    const { 
      business_date, 
      device_id = 'primary', 
      device_name = 'POS Terminal',
      total_sales, 
      total_orders,
      delivery_sales = 0,
      delivery_orders = 0,
      dine_in_sales = 0,
      dine_in_orders = 0,
      takeaway_sales = 0,
      takeaway_orders = 0,
      completed_sales = 0,
      completed_orders = 0,
      pending_sales = 0,
      pending_orders = 0,
      cancelled_sales = 0,
      cancelled_orders = 0,
      daily_expenses = 0,
      expenses_count = 0,
      opening_balance = 0,
      shift_open = false,
      expense_items = []
    } = req.body;

    if (!business_date) {
      return res.status(400).json({ error: 'business_date is required (YYYY-MM-DD)' });
    }

    const numericTotalSales = Math.max(0, Number(total_sales) || 0);
    const numericTotalOrders = Math.max(0, parseInt(total_orders, 10) || 0);
    const numericDeliverySales = Math.max(0, Number(delivery_sales) || 0);
    const numericDeliveryOrders = Math.max(0, parseInt(delivery_orders, 10) || 0);
    const numericDineInSales = Math.max(0, Number(dine_in_sales) || 0);
    const numericDineInOrders = Math.max(0, parseInt(dine_in_orders, 10) || 0);
    const numericTakeawaySales = Math.max(0, Number(takeaway_sales) || 0);
    const numericTakeawayOrders = Math.max(0, parseInt(takeaway_orders, 10) || 0);
    const numericCompletedSales = Math.max(0, Number(completed_sales) || 0);
    const numericCompletedOrders = Math.max(0, parseInt(completed_orders, 10) || 0);
    const numericPendingSales = Math.max(0, Number(pending_sales) || 0);
    const numericPendingOrders = Math.max(0, parseInt(pending_orders, 10) || 0);
    const numericCancelledSales = Math.max(0, Number(cancelled_sales) || 0);
    const numericCancelledOrders = Math.max(0, parseInt(cancelled_orders, 10) || 0);
    const numericDailyExpenses = Math.max(0, Number(daily_expenses) || 0);
    const numericExpensesCount = Math.max(0, parseInt(expenses_count, 10) || 0);
    const numericOpeningBalance = Math.max(0, Number(opening_balance) || 0);
    const boolShiftOpen = Boolean(shift_open);
    const safeExpenseItems = Array.isArray(expense_items)
      ? expense_items.slice(0, 50).map((e) => ({
          category: String(e?.category || 'Expense'),
          amount: Math.max(0, Number(e?.amount) || 0),
          description: e?.description ? String(e.description) : ''
        }))
      : [];

    const nowIso = new Date().toISOString();

    const baseV2Payload = {
      business_date,
      device_id: String(device_id).trim() || 'primary',
      device_name: String(device_name).trim() || 'POS Terminal',
      total_sales: numericTotalSales,
      total_orders: numericTotalOrders,
      delivery_sales: numericDeliverySales,
      delivery_orders: numericDeliveryOrders,
      dine_in_sales: numericDineInSales,
      dine_in_orders: numericDineInOrders,
      takeaway_sales: numericTakeawaySales,
      takeaway_orders: numericTakeawayOrders,
      last_sync_at: nowIso,
      updated_at: nowIso
    };

    // 1. Try Upserting into daily_sales_v2 (including expenses + opening balance)
    let v2Success = false;
    let { error: v2Error } = await supabase
      .from('daily_sales_v2')
      .upsert(
        {
          ...baseV2Payload,
          completed_sales: numericCompletedSales,
          completed_orders: numericCompletedOrders,
          pending_sales: numericPendingSales,
          pending_orders: numericPendingOrders,
          cancelled_sales: numericCancelledSales,
          cancelled_orders: numericCancelledOrders,
          daily_expenses: numericDailyExpenses,
          expenses_count: numericExpensesCount,
          opening_balance: numericOpeningBalance,
          shift_open: boolShiftOpen,
          expense_items: safeExpenseItems
        },
        { onConflict: 'business_date,device_id' }
      );

    if (v2Error && /column|schema cache/i.test(String(v2Error.message || ''))) {
      // Fallback if ALTER TABLE v2 columns haven't been run in Supabase yet
      const retry = await supabase
        .from('daily_sales_v2')
        .upsert(baseV2Payload, { onConflict: 'business_date,device_id' });
      v2Error = retry.error;
    }

    if (!v2Error) {
      v2Success = true;
    } else {
      console.warn('[Sync API] daily_sales_v2 upsert error (falling back to legacy):', v2Error.message);
    }

    // 2. Also keep legacy daily_sales updated for backward compatibility
    await supabase
      .from('daily_sales')
      .upsert(
        {
          business_date,
          total_sales: numericTotalSales,
          total_orders: numericTotalOrders,
          last_sync_at: nowIso,
          updated_at: nowIso
        },
        { onConflict: 'business_date' }
      );

    return res.status(200).json({
      success: true,
      message: 'Daily sales updated successfully',
      data: {
        business_date,
        device_id,
        total_sales: numericTotalSales,
        total_orders: numericTotalOrders,
        delivery_sales: numericDeliverySales,
        dine_in_sales: numericDineInSales,
        takeaway_sales: numericTakeawaySales,
        v2_synced: v2Success
      }
    });
  } catch (error) {
    console.error('[Sync API] Fatal error:', error);
    return res.status(500).json({ error: error.message });
  }
}
