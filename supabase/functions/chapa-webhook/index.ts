/**
 * Chapa webhook — Supabase Edge Function (backend).
 * URL: https://<project-ref>.supabase.co/functions/v1/chapa-webhook
 *
 * Secrets (Dashboard → Edge Functions → Secrets):
 *   CHAPA_SECRET_KEY
 *   CHAPA_WEBHOOK_SECRET
 *   (SUPABASE_SERVICE_ROLE_KEY is auto-injected as SUPABASE_SERVICE_ROLE_KEY)
 *
 * verify_jwt must be false so Chapa can POST without a user JWT.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import {
  chapaVerify,
  corsHeaders,
  verifyChapaWebhookSignature,
} from '../_shared/chapa.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
    })
  }

  const rawBody = await req.text()

  const skipSig =
    Deno.env.get('ALLOW_UNVERIFIED_CHAPA_WEBHOOK') === '1' &&
    Deno.env.get('DENO_ENV') !== 'production' &&
    Deno.env.get('ENVIRONMENT') !== 'production'

  if (!skipSig) {
    const valid = await verifyChapaWebhookSignature(rawBody, req.headers)
    if (!valid) {
      console.warn('[chapa-webhook] invalid signature')
      return new Response(JSON.stringify({ error: 'Invalid signature' }), {
        status: 401,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }
  }

  try {
    const event = rawBody ? JSON.parse(rawBody) : {}
    const txRef =
      event.tx_ref ||
      event.trx_ref ||
      event.data?.tx_ref ||
      event.data?.trx_ref ||
      ''

    if (!txRef) {
      return new Response(JSON.stringify({ error: 'Missing tx_ref' }), {
        status: 400,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    // Never trust webhook body alone — confirm with Chapa Verify API
    const verified = await chapaVerify(String(txRef))

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    if (verified.ok) {
      if (verified.amount == null || Number.isNaN(Number(verified.amount))) {
        console.error('[chapa-webhook] verify missing amount', txRef)
        return new Response(JSON.stringify({ error: 'Verify response missing amount' }), {
          status: 502,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        })
      }

      const { data, error } = await supabase.rpc('confirm_order_payment', {
        p_tx_ref: String(txRef),
        p_chapa_ref: verified.reference || null,
        p_payment_reference: verified.reference || null,
        p_payment_channel: event.payment_method || event.data?.payment_method || 'chapa',
        p_payload: { webhook: event, verify: verified.raw },
        p_amount: Number(verified.amount),
        p_currency: verified.currency || 'ETB',
      })

      if (error) {
        console.error('[chapa-webhook] confirm failed', error)
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        })
      }

      return new Response(
        JSON.stringify({ ok: true, released_to_kitchen: true, order: data }),
        { status: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
      )
    }

    const { error: failErr } = await supabase.rpc('mark_order_payment_failed', {
      p_tx_ref: String(txRef),
      p_payload: { webhook: event, verify: verified.raw },
    })

    if (failErr) {
      console.error('[chapa-webhook] mark failed', failErr)
      return new Response(JSON.stringify({ error: failErr.message }), {
        status: 500,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    return new Response(
      JSON.stringify({
        ok: true,
        released_to_kitchen: false,
        reason: verified.status || 'not_success',
      }),
      { status: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('[chapa-webhook]', err)
    return new Response(
      JSON.stringify({ error: (err as Error).message || 'Webhook error' }),
      { status: 500, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
    )
  }
})
