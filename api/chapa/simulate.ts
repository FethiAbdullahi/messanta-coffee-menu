import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../_lib/supabaseAdmin'

/**
 * POST /api/chapa/simulate
 * Dev/test only. Marks order paid via secure RPC so the desk receives it.
 * Disabled unless ALLOW_PAYMENT_SIMULATE=1 (never enable in real production with live money).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (process.env.ALLOW_PAYMENT_SIMULATE !== '1') {
    return res.status(403).json({ error: 'Payment simulation disabled' })
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const orderId = String(body.orderId || '')
    if (!orderId) return res.status(400).json({ error: 'orderId required' })

    const sb = getSupabaseAdmin()
    const { error } = await sb.rpc('simulate_order_payment', { p_order_id: orderId })
    if (error) return res.status(500).json({ error: error.message })

    return res.status(200).json({ ok: true, released_to_kitchen: true })
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message })
  }
}
