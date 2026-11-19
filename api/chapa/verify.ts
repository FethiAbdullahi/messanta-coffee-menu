import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../_lib/supabaseAdmin'
import { chapaVerify, isChapaSecretConfigured } from '../_lib/chapa'

/**
 * GET /api/chapa/verify?tx_ref=... | ?order_id=...
 * Browser return-url helper: re-check Chapa and confirm payment if webhook was delayed.
 * Still never releases without a successful verify.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!isChapaSecretConfigured()) {
    return res.status(503).json({ error: 'Chapa not configured', paid: false })
  }

  try {
    const sb = getSupabaseAdmin()
    let txRef = String(req.query.tx_ref || '')
    const orderId = String(req.query.order_id || '')

    if (!txRef && orderId) {
      const { data } = await sb.from('orders').select('tx_ref').eq('id', orderId).single()
      txRef = data?.tx_ref || ''
    }

    if (!txRef) {
      return res.status(400).json({ error: 'tx_ref or order_id required', paid: false })
    }

    const verified = await chapaVerify(txRef)
    if (!verified.ok) {
      return res.status(200).json({ paid: false, status: verified.status })
    }

    if (verified.amount == null || Number.isNaN(Number(verified.amount))) {
      return res.status(502).json({ paid: false, error: 'Verify response missing amount' })
    }

    const { data, error } = await sb.rpc('confirm_order_payment', {
      p_tx_ref: txRef,
      p_chapa_ref: verified.reference || null,
      p_payment_reference: verified.reference || null,
      p_payment_channel: 'chapa',
      p_payload: { verify: verified.raw, source: 'return_url' },
      p_amount: Number(verified.amount),
      p_currency: verified.currency || 'ETB',
    })

    if (error) {
      return res.status(500).json({ error: error.message, paid: false })
    }

    return res.status(200).json({ paid: true, order: data })
  } catch (err) {
    console.error('[chapa/verify]', err)
    return res.status(500).json({ error: (err as Error).message, paid: false })
  }
}
