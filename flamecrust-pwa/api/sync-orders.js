import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SYNC_SECRET = process.env.SYNC_SECRET || 'Azan@181314Sync2026';

const supabase = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export default async function handler(req, res) {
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

    if (!supabase) {
      return res.status(500).json({ error: 'Supabase not configured' });
    }

    const incomingOrders = Array.isArray(req.body?.orders)
      ? req.body.orders
      : req.body?.order_id
        ? [req.body]
        : [];

    if (incomingOrders.length === 0) {
      return res.status(400).json({ error: 'orders array is required' });
    }

    const nowIso = new Date().toISOString();
    const rows = incomingOrders
      .filter((o) => o && o.order_id && o.business_date)
      .slice(0, 100)
      .map((o) => ({
        order_id: String(o.order_id),
        order_number: String(o.order_number || ''),
        business_date: String(o.business_date).slice(0, 10),
        device_id: String(o.device_id || 'primary').trim() || 'primary',
        device_name: String(o.device_name || 'Main POS').trim() || 'Main POS',
        order_type: String(o.order_type || 'DINE_IN').toUpperCase(),
        lifecycle_state: String(o.lifecycle_state || 'ACTIVE').toUpperCase(),
        payment_state: String(o.payment_state || 'UNPAID').toUpperCase(),
        payment_method: o.payment_method ? String(o.payment_method) : null,
        customer_name: o.customer_name ? String(o.customer_name) : null,
        customer_phone: o.customer_phone ? String(o.customer_phone) : null,
        delivery_address: o.delivery_address ? String(o.delivery_address) : null,
        table_name: o.table_name ? String(o.table_name) : null,
        waiter_name: o.waiter_name ? String(o.waiter_name) : null,
        rider_name: o.rider_name ? String(o.rider_name) : null,
        cashier_name: o.cashier_name ? String(o.cashier_name) : null,
        subtotal: Math.max(0, Number(o.subtotal) || 0),
        discount_total: Math.max(0, Number(o.discount_total) || 0),
        service_charge: Math.max(0, Number(o.service_charge) || 0),
        delivery_fee: Math.max(0, Number(o.delivery_fee) || 0),
        tax_total: Math.max(0, Number(o.tax_total) || 0),
        grand_total: Math.max(0, Number(o.grand_total) || 0),
        paid_total: Math.max(0, Number(o.paid_total) || 0),
        is_edited: Boolean(o.is_edited),
        items: Array.isArray(o.items) ? o.items : [],
        edit_history: Array.isArray(o.edit_history) ? o.edit_history : [],
        created_at: o.created_at || nowIso,
        updated_at: o.updated_at || nowIso,
        synced_at: nowIso
      }));

    if (rows.length === 0) {
      return res.status(400).json({ error: 'No valid orders in payload' });
    }

    const { error } = await supabase
      .from('orders_cloud')
      .upsert(rows, { onConflict: 'order_id' });

    if (error) {
      console.error('[Sync Orders API] Upsert error:', error.message);
      return res.status(500).json({ error: error.message });
    }

    return res.status(200).json({
      success: true,
      synced: rows.length
    });
  } catch (error) {
    console.error('[Sync Orders API] Fatal error:', error);
    return res.status(500).json({ error: error.message });
  }
}
