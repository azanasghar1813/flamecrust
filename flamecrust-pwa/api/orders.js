import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PIN_CODE = process.env.APP_PIN || '1813';

const supabase = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-pin');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed. Use GET.' });
  }

  try {
    const providedPin = req.headers['x-pin'] || req.query.pin;
    if (providedPin !== PIN_CODE) {
      return res.status(401).json({ error: 'Unauthorized: Invalid PIN code' });
    }

    if (!supabase) {
      return res.status(500).json({ error: 'Supabase not configured' });
    }

    const date = String(req.query.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required' });
    }

    const { data, error } = await supabase
      .from('orders_cloud')
      .select('*')
      .eq('business_date', date)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      console.error('[Orders API] Fetch error:', error.message);
      return res.status(500).json({ error: error.message });
    }

    return res.status(200).json({
      business_date: date,
      count: (data || []).length,
      orders: data || []
    });
  } catch (error) {
    console.error('[Orders API] Fatal error:', error);
    return res.status(500).json({ error: error.message });
  }
}
