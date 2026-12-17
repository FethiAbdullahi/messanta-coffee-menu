import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../_lib/supabaseAdmin'
import { chapaInitialize, isChapaSecretConfigured } from '../_lib/chapa'

function siteOrigin(req: VercelRequest): string {
  const fromEnv = (process.env.VITE_PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL || '').replace(/\/$/, '')
  if (fromEnv) return fromEnv
  const proto = (req.headers['x-forwarded-proto'] as string) || 'https'
  const host = req.headers['x-forwarded-host'] || req.headers.host
  return `${proto}://${host}`
}

/**
 * POST /api/chapa/initialize
 * Body: { orderId, email, firstName, lastName, phone? }
 * Creates Chapa checkout for a pending_payment order. Does NOT release to kitchen.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!isChapaSecretConfigured()) {
    return res.status(503).json({
      error: 'Chapa secret not configured yet',
      code: 'CHAPA_NOT_CONFIGURED',
    })
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const orderId = String(body.orderId || '')
    const email = String(body.email || '').trim()
    const firstName = String(body.firstName || body.first_name || 'Guest').trim() || 'Guest'
    const lastName = String(body.lastName || body.last_name || 'Customer').trim() || 'Customer'
    const phone = body.phone ? String(body.phone).trim() : undefined

    if (!orderId || !email) {
      return res.status(400).json({ error: 'orderId and email are required' })
    }

    const sb = getSupabaseAdmin()
    const { data: order, error } = await sb.from('orders').select('*').eq('id', orderId).single()
    if (error || !order) {
      return res.status(404).json({ error: 'Order not found' })
    }

    if (order.status !== 'pending_payment' && order.status !== 'payment_failed') {
      return res.status(409).json({
        error: 'Order is not awaiting payment',
        status: order.status,
      })
    }

    await sb
      .from('orders')
      .update({
        customer_email: email,
        customer_name: `${firstName} ${lastName}`.trim(),
        customer_phone: phone || null,
        payment_provider: 'chapa',
        status: 'pending_payment',
      })
      .eq('id', orderId)

    const origin = siteOrigin(req)
    const init = await chapaInitialize({
      amount: Number(order.total),
      currency: order.currency || 'ETB',
      email,
      first_name: firstName,
      last_name: lastName,
      phone_number: phone,
      tx_ref: order.tx_ref,
      callback_url: `${origin}/api/chapa/webhook`,
      return_url: `${origin}/order/success/${order.id}`,
      meta: {
        order_id: order.id,
        order_number: order.order_number,
        order_type: order.order_type || 'takeaway',
        ...(order.table_number != null ? { table_number: order.table_number } : {}),
      },
    })

    return res.status(200).json({
      checkout_url: init.checkout_url,
      tx_ref: init.tx_ref,
      order_id: order.id,
    })
  } catch (err) {
    console.error('[chapa/initialize]', err)
    return res.status(500).json({ error: (err as Error).message || 'Initialize failed' })
  }
}
