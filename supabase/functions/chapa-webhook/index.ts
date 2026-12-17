/**
 * Chapa notifications — Supabase Edge Function
 *
 * IMPORTANT: Chapa's hosted checkout calls callback_url during payment-submit.
 * If we respond with 4xx/5xx/302, Chapa's UI shows "500 Internal Server Error"
 * EVEN WHEN THE PAYMENT ALREADY SUCCEEDED. Always ACK with HTTP 200.
 *
 * Confirmations still require Chapa Verify API success before status → paid.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import {
  chapaVerify,
  corsHeaders,
  verifyChapaWebhookSignature,
} from '../_shared/chapa.ts'

function pickTxRef(source: Record<string, unknown>): string {
  const data = (source.data && typeof source.data === 'object'
    ? (source.data as Record<string, unknown>)
    : {}) as Record<string, unknown>
  return String(
    source.tx_ref ||
      source.trx_ref ||
      source.merchant_reference ||
      data.tx_ref ||
      data.trx_ref ||
      data.merchant_reference ||
      ''
  )
}

function json200(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
  })
}

async function confirmPaid(
  txRef: string,
  channelHint: string | null,
  payload: Record<string, unknown>
) {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  )

  const { data: order } = await supabase
    .from('orders')
    .select('id, total, currency, status, tx_ref')
    .eq('tx_ref', String(txRef))
    .maybeSingle()

  if (!order) {
    console.error('[chapa-webhook] order_not_found for tx_ref', txRef)
    return {
      ok: true,
      paid: false,
      released_to_kitchen: false,
      reason: 'order_not_found',
      tx_ref: txRef,
    }
  }

  const verified = await chapaVerify(String(txRef))

  if (!verified.ok) {
    const failed = ['failed', 'cancelled', 'canceled', 'declined'].includes(
      String(verified.status || '').toLowerCase()
    )
    // Never mark failed on "pending" — callback can race ahead of settlement
    if (failed) {
      const { error: failErr } = await supabase.rpc('mark_order_payment_failed', {
        p_tx_ref: String(txRef),
        p_payload: { ...payload, verify: verified.raw },
      })
      if (failErr) console.error('[chapa-webhook] mark failed', failErr)
    }
    return {
      ok: true,
      paid: false,
      released_to_kitchen: false,
      reason: verified.status || 'not_success',
      order_id: order.id,
    }
  }

  // Use our order total for RPC match (avoids Chapa float/format mismatches → 500 UI)
  const { data, error } = await supabase.rpc('confirm_order_payment', {
    p_tx_ref: String(txRef),
    p_chapa_ref: verified.reference || null,
    p_payment_reference: verified.reference || null,
    p_payment_channel: channelHint || 'chapa',
    p_payload: {
      ...payload,
      verify: verified.raw,
      verified_amount: verified.amount,
    },
    p_amount: Number(order.total),
    p_currency: order.currency || verified.currency || 'ETB',
  })

  if (error) {
    console.error('[chapa-webhook] confirm failed', error)
    // Still ACK 200 to Chapa so payment-submit does not show their 500 page
    return {
      ok: true,
      paid: false,
      released_to_kitchen: false,
      reason: 'confirm_failed',
      error: error.message,
      order_id: order.id,
    }
  }

  return {
    ok: true,
    paid: true,
    released_to_kitchen: true,
    order: data,
    order_id: order.id,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() })
  }

  try {
    if (req.method === 'GET') {
      const url = new URL(req.url)
      const txRef =
        url.searchParams.get('trx_ref') ||
        url.searchParams.get('tx_ref') ||
        url.searchParams.get('merchant_reference') ||
        ''
      const status = (url.searchParams.get('status') || '').toLowerCase()
      const refId = url.searchParams.get('ref_id') || url.searchParams.get('reference') || ''

      if (!txRef) {
        // ACK anyway — missing ref must not 500 Chapa's UI
        return json200({ ok: true, paid: false, reason: 'missing_trx_ref' })
      }

      const result = await confirmPaid(txRef, 'chapa_callback', {
        source: 'callback_get',
        status,
        ref_id: refId,
        query: Object.fromEntries(url.searchParams.entries()),
      })

      // Never redirect / never non-200 — Chapa payment-submit treats that as failure UI
      return json200(result)
    }

    if (req.method !== 'POST') {
      return json200({ ok: false, reason: 'method_not_allowed' })
    }

    const rawBody = await req.text()

    const skipSig =
      Deno.env.get('ALLOW_UNVERIFIED_CHAPA_WEBHOOK') === '1' &&
      Deno.env.get('DENO_ENV') !== 'production' &&
      Deno.env.get('ENVIRONMENT') !== 'production'

    if (!skipSig) {
      const valid = await verifyChapaWebhookSignature(rawBody, req.headers)
      if (!valid) {
        console.warn(
          '[chapa-webhook] signature mismatch — confirming only if Chapa verify API succeeds'
        )
      }
    }

    const event = rawBody ? JSON.parse(rawBody) : {}
    const txRef = pickTxRef(event as Record<string, unknown>)

    if (!txRef) {
      return json200({ ok: true, paid: false, reason: 'missing_tx_ref' })
    }

    const channel =
      (event as { payment_method?: string }).payment_method ||
      (event as { data?: { payment_method?: string } }).data?.payment_method ||
      'chapa'

    const result = await confirmPaid(txRef, channel, { source: 'webhook_post', webhook: event })
    return json200(result)
  } catch (err) {
    console.error('[chapa-webhook]', err)
    // Last resort: still 200 so Chapa UI does not 500 after a successful charge
    return json200({
      ok: true,
      paid: false,
      reason: 'handler_error',
      error: (err as Error).message || 'Webhook error',
    })
  }
})
