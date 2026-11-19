import type { VercelRequest, VercelResponse } from '@vercel/node'
import { getSupabaseAdmin } from '../_lib/supabaseAdmin'
import {
  chapaVerify,
  isChapaSecretConfigured,
  verifyChapaWebhookSignature,
} from '../_lib/chapa'

function readRawBody(req: VercelRequest): string {
  if (typeof req.body === 'string') return req.body
  return JSON.stringify(req.body ?? {})
}

/**
 * POST /api/chapa/webhook
 *
 * Only successful, verified payments release the order to the kitchen (status = paid).
 * Declined / failed payments mark payment_failed and never appear on the order desk.
 * Idempotent for duplicate webhook deliveries.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  if (!isChapaSecretConfigured()) {
    return res.status(503).json({ error: 'Chapa not configured' })
  }

  const rawBody = readRawBody(req)
  const headers = req.headers as Record<string, string | string[] | undefined>

  // Allow skipping signature only in explicit local/dev with ALLOW_UNVERIFIED_CHAPA_WEBHOOK=1
  const skipSig =
    process.env.ALLOW_UNVERIFIED_CHAPA_WEBHOOK === '1' &&
    process.env.NODE_ENV !== 'production'

  if (!skipSig && !verifyChapaWebhookSignature(rawBody, headers)) {
    console.warn('[chapa/webhook] invalid signature')
    return res.status(401).json({ error: 'Invalid signature' })
  }

  try {
    const event = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const txRef =
      event.tx_ref ||
      event.trx_ref ||
      event.data?.tx_ref ||
      event.data?.trx_ref ||
      ''

    if (!txRef) {
      return res.status(400).json({ error: 'Missing tx_ref' })
    }

    // Never trust webhook alone — verify with Chapa API
    const verified = await chapaVerify(String(txRef))
    const sb = getSupabaseAdmin()

    if (verified.ok) {
      if (verified.amount == null || Number.isNaN(Number(verified.amount))) {
        console.error('[chapa/webhook] verify missing amount', txRef)
        return res.status(502).json({ error: 'Verify response missing amount' })
      }

      const { data, error } = await sb.rpc('confirm_order_payment', {
        p_tx_ref: String(txRef),
        p_chapa_ref: verified.reference || null,
        p_payment_reference: verified.reference || null,
        p_payment_channel: event.payment_method || event.data?.payment_method || 'chapa',
        p_payload: { webhook: event, verify: verified.raw },
        p_amount: Number(verified.amount),
        p_currency: verified.currency || 'ETB',
      })

      if (error) {
        console.error('[chapa/webhook] confirm failed', error)
        return res.status(500).json({ error: error.message })
      }

      // Order is now paid → realtime notifies /orders desk
      return res.status(200).json({ ok: true, released_to_kitchen: true, order: data })
    }

    // Payment not successful — do not release to kitchen
    const { error: failErr } = await sb.rpc('mark_order_payment_failed', {
      p_tx_ref: String(txRef),
      p_payload: { webhook: event, verify: verified.raw },
    })

    if (failErr) {
      console.error('[chapa/webhook] mark failed', failErr)
      return res.status(500).json({ error: failErr.message })
    }

    return res.status(200).json({
      ok: true,
      released_to_kitchen: false,
      reason: verified.status || 'not_success',
    })
  } catch (err) {
    console.error('[chapa/webhook]', err)
    return res.status(500).json({ error: (err as Error).message || 'Webhook error' })
  }
}
