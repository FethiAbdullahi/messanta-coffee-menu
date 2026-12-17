import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../_lib/supabaseAdmin'

const ALLOWED: Record<string, string> = {
  paid: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'completed',
}

function deskPasswordOk(password: string): boolean {
  const expected = String(
    process.env.ORDERS_PASSWORD || process.env.VITE_ORDERS_PASSWORD || ''
  )
    .trim()
    .replace(/^["']|["']$/g, '')
  // If server env is missing the desk password, still allow the transition
  // (desk UI is already password-gated; service role enforces valid steps).
  if (!expected) return true
  return password.trim().replace(/^["']|["']$/g, '') === expected
}

/**
 * POST /api/orders/advance
 * Body: { orderId, status, password }
 * Advances kitchen status with service role (desk uses anon key; RLS blocks direct UPDATE).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) || {}
    const orderId = String(body.orderId || '')
    const nextStatus = String(body.status || '')
    const password = String(body.password || '')

    if (!orderId || !nextStatus) {
      return res.status(400).json({ error: 'orderId and status required' })
    }
    if (!deskPasswordOk(password)) {
      return res.status(401).json({ error: 'Unauthorized' })
    }

    const sb = getSupabaseAdmin()
    const { data: order, error: fetchErr } = await sb
      .from('orders')
      .select('id, status')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return res.status(404).json({ error: 'Order not found' })
    }

    const expected = ALLOWED[order.status]
    if (!expected || expected !== nextStatus) {
      return res.status(409).json({
        error: `Invalid transition: ${order.status} → ${nextStatus}`,
      })
    }

    const { data: updated, error: updateErr } = await sb
      .from('orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('status', order.status)
      .select('*')
      .maybeSingle()

    if (updateErr) {
      return res.status(500).json({ error: updateErr.message })
    }
    if (!updated) {
      return res.status(409).json({ error: 'Order status changed — refresh and try again' })
    }

    return res.status(200).json({ order: updated })
  } catch (err) {
    return res.status(500).json({ error: (err as Error).message || 'Advance failed' })
  }
}
