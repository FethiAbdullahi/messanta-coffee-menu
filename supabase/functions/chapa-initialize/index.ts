/**
 * Start Chapa payment (secret key stays on Supabase — never in the browser).
 * Default: hosted checkout.chapa.co (reliable).
 * Optional mode=inline for Chapa Inline.js (requires direct-charge enabled on merchant).
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import {
  chapaInitialize,
  corsHeaders,
  emailFromPhone,
  normalizeEtPhone,
  toChapaPhone,
  toInlineMobile,
} from '../_shared/chapa.ts'

/** Chapa merchant refs should stay short (dashboard showed N/A with long refs). */
function freshTxRef(): string {
  const stamp = Date.now().toString(36)
  const rand = Math.random().toString(36).slice(2, 6)
  return `ms${stamp}${rand}`.slice(0, 20)
}

const ALLOWED_RETURN_HOSTS = new Set([
  'menu.messanta.com',
  'messanta-coffee-menu.vercel.app',
  'localhost',
  '127.0.0.1',
])

/** Only the live site or local dev may be used as Chapa's return address. */
function returnSite(requested: string, fallback: string): string {
  const clean = (value: string) => value.trim().replace(/\/$/, '')
  try {
    const url = new URL(clean(requested))
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
    const secure = url.protocol === 'https:' || (local && url.protocol === 'http:')
    if (secure && ALLOWED_RETURN_HOSTS.has(url.hostname)) return url.origin
  } catch {
    /* use the configured site */
  }
  return clean(fallback)
}

function amountForChapa(total: unknown): string {
  const n = Number(total)
  if (!Number.isFinite(n) || n <= 0) throw new Error('Invalid order amount')
  // Prefer whole ETB amounts when possible (avoids some charge init failures)
  return Number.isInteger(n) ? String(n) : n.toFixed(2)
}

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

  try {
    const body = await req.json()
    const orderId = String(body.orderId || '')
    const phoneRaw = String(body.phone || '').trim()
    const firstName = String(body.firstName || 'Guest').trim() || 'Guest'
    const lastName = String(body.lastName || 'Customer').trim() || 'Customer'
    // Hosted is the reliable path; inline often returns "Charge failed to initiate"
    const mode = String(body.mode || 'hosted').toLowerCase() === 'inline' ? 'inline' : 'hosted'

    if (!orderId || !phoneRaw) {
      return new Response(JSON.stringify({ error: 'orderId and phone are required' }), {
        status: 400,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    const phone = normalizeEtPhone(phoneRaw)
    const chapaPhone = toChapaPhone(phoneRaw)
    const inlineMobile = toInlineMobile(phoneRaw)
    if (chapaPhone.length !== 10 || !/^0[79]\d{8}$/.test(chapaPhone)) {
      return new Response(
        JSON.stringify({ error: 'Enter a valid Ethiopian phone (09xxxxxxxx or 07xxxxxxxx)' }),
        {
          status: 400,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        }
      )
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const { data: order, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (error || !order) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    if (order.status !== 'pending_payment' && order.status !== 'payment_failed') {
      return new Response(
        JSON.stringify({ error: 'Order is not awaiting payment', status: order.status }),
        {
          status: 409,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        }
      )
    }

    if (order.order_type === 'dine_in' && order.table_number == null) {
      return new Response(
        JSON.stringify({
          error: 'Scan a table QR or the front-desk takeaway QR before paying',
          code: 'NO_SERVICE_CONTEXT',
        }),
        {
          status: 400,
          headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
        }
      )
    }

    const email = emailFromPhone(phone)
    const amount = amountForChapa(order.total)
    // New tx_ref every attempt — reused refs often fail Chapa init/charge
    const txRef = freshTxRef()

    await supabase
      .from('orders')
      .update({
        tx_ref: txRef,
        customer_phone: phone,
        customer_name: `${firstName} ${lastName}`.trim(),
        customer_email: email,
        payment_provider: 'chapa',
        status: 'pending_payment',
      })
      .eq('id', orderId)

    const configured = (
      Deno.env.get('PUBLIC_SITE_URL') ||
      Deno.env.get('VITE_PUBLIC_SITE_URL') ||
      'https://menu.messanta.com'
    ).replace(/\/$/, '')
    const site = returnSite(String(body.returnOrigin || ''), configured)
    if (!site) {
      throw new Error('PUBLIC_SITE_URL secret is required for return_url')
    }
    if (/localhost|127\.0\.0\.1/i.test(site)) {
      console.warn(
        '[chapa-initialize] PUBLIC_SITE_URL is localhost — guests will not return to production success page; set the live HTTPS URL in Edge Function secrets'
      )
    }

    const projectUrl = Deno.env.get('SUPABASE_URL')!.replace(/\/$/, '')
    const webhookUrl = `${projectUrl}/functions/v1/chapa-webhook`
    const returnUrl = `${site}/order/success/${order.id}`
    // callback_url must not 500 — use the success page (SPA always 200).
    // Kitchen release still happens via: return page verify + Dashboard POST webhook.
    const callbackUrl = returnUrl

    if (mode === 'inline') {
      return new Response(
        JSON.stringify({
          mode: 'inline',
          order_id: order.id,
          tx_ref: txRef,
          amount,
          currency: order.currency || 'ETB',
          phone: chapaPhone,
          mobile: inlineMobile,
          first_name: firstName,
          last_name: lastName,
          email,
          callback_url: webhookUrl,
          return_url: returnUrl,
        }),
        { status: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
      )
    }

    const meta: Record<string, unknown> = {
      order_id: order.id,
      order_number: order.order_number,
      order_type: order.order_type || 'takeaway',
    }
    // Never send null — Chapa payment-submit has returned 500 with null meta values
    if (order.table_number != null) meta.table_number = order.table_number

    const init = await chapaInitialize({
      amount: Number(amount),
      currency: order.currency || 'ETB',
      email,
      first_name: firstName,
      last_name: lastName,
      phone_number: chapaPhone,
      tx_ref: txRef,
      callback_url: callbackUrl,
      return_url: returnUrl,
      meta,
    })

    return new Response(
      JSON.stringify({
        mode: 'hosted',
        checkout_url: init.checkout_url,
        tx_ref: init.tx_ref,
        order_id: order.id,
        phone: chapaPhone,
      }),
      { status: 200, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
    )
  } catch (err) {
    console.error('[chapa-initialize]', err)
    return new Response(
      JSON.stringify({ error: (err as Error).message || 'Initialize failed' }),
      { status: 500, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
    )
  }
})
