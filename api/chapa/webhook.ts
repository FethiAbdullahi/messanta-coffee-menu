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

function pickTxRef(event: Record<string, unknown>): string {
  const data =
    event.data && typeof event.data === 'object'
      ? (event.data as Record<string, unknown>)
      : {}
  return String(
    event.tx_ref ||
      event.trx_ref ||
      event.merchant_reference ||
      data.tx_ref ||
      data.trx_ref ||
      data.merchant_reference ||
      ''
  )
}

async function confirmPaid(
  txRef: string,
  channelHint: string | null,
  payload: Record<string, unknown>
) {
  const verified = await chapaVerify(String(txRef))
  const sb = getSupabaseAdmin()

  if (!verified.ok) {
    await sb.rpc('mark_order_payment_failed', {
      p_tx_ref: String(txRef),
      p_payload: { ...payload, verify: verified.raw },
    })
    return {
      ok: true,
      paid: false,
      released_to_kitchen: false,
      reason: verified.status || 'not_success',
    }
  }

  if (verified.amount == null || Number.isNaN(Number(verified.amount))) {
    return { ok: false, error: 'Verify response missing amount', status: 502 as const }
  }

  const { data, error } = await sb.rpc('confirm_order_payment', {
    p_tx_ref: String(txRef),
    p_chapa_ref: verified.reference || null,
    p_payment_reference: verified.reference || null,
    p_payment_channel: channelHint || 'chapa',
    p_payload: { ...payload, verify: verified.raw },
    p_amount: Number(verified.amount),
    p_currency: verified.currency || 'ETB',
  })

  if (error) {
    console.error('[chapa/webhook] confirm failed', error)
    return { ok: false, error: error.message, status: 500 as const }
  }

  return { ok: true, paid: true, released_to_kitchen: true, order: data }
}

/**
 * GET/POST /api/chapa/webhook
 * GET  = Chapa callback_url (?trx_ref=&status=)
 * POST = Dashboard webhook (HMAC)
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isChapaSecretConfigured()) {
    return res.status(503).json({ error: 'Chapa not configured' })
  }

  try {
    if (req.method === 'GET') {
      const q = req.query || {}
      const txRef = String(
        q.trx_ref || q.tx_ref || q.merchant_reference || ''
      )
      if (!txRef) return res.status(400).json({ error: 'Missing trx_ref' })

      const result = await confirmPaid(txRef, 'chapa_callback', {
        source: 'callback_get',
        query: q,
      })
      if (result.ok === false) return res.status(result.status || 500).json(result)

      const site = (process.env.PUBLIC_SITE_URL || process.env.VITE_PUBLIC_SITE_URL || '').replace(
        /\/$/,
        ''
      )
      const orderId =
        result.order && typeof result.order === 'object' && 'id' in result.order
          ? String((result.order as { id: string }).id)
          : ''
      if (site && orderId && !q.noredirect) {
        return res.redirect(302, `${site}/order/success/${orderId}`)
      }
      return res.status(200).json(result)
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST')
      return res.status(405).json({ error: 'Method not allowed' })
    }

    const rawBody = readRawBody(req)
    const headers = req.headers as Record<string, string | string[] | undefined>
    const skipSig =
      process.env.ALLOW_UNVERIFIED_CHAPA_WEBHOOK === '1' &&
      process.env.NODE_ENV !== 'production'

    if (!skipSig && !verifyChapaWebhookSignature(rawBody, headers)) {
      console.warn(
        '[chapa/webhook] signature mismatch — confirming only if Chapa verify API succeeds'
      )
    }

    const event =
      typeof req.body === 'string' ? JSON.parse(req.body) : (req.body as Record<string, unknown>) || {}
    const txRef = pickTxRef(event)
    if (!txRef) return res.status(400).json({ error: 'Missing tx_ref' })

    const channel =
      String(event.payment_method || (event.data as { payment_method?: string })?.payment_method || 'chapa')

    const result = await confirmPaid(txRef, channel, { source: 'webhook_post', webhook: event })
    if (result.ok === false) return res.status(result.status || 500).json(result)
    return res.status(200).json(result)
  } catch (err) {
    console.error('[chapa/webhook]', err)
    return res.status(500).json({ error: (err as Error).message || 'Webhook error' })
  }
}
