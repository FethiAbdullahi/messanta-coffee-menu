/** Shared Chapa helpers for Supabase Edge Functions (Deno). */

const CHAPA_BASE = 'https://api.chapa.co/v1'

export function getChapaSecretKey(): string {
  const key = Deno.env.get('CHAPA_SECRET_KEY') || ''
  if (!key) throw new Error('CHAPA_SECRET_KEY is not configured in Edge Function secrets')
  return key
}

export function getWebhookSecret(): string {
  return (
    Deno.env.get('CHAPA_WEBHOOK_SECRET') ||
    Deno.env.get('CHAPA_SECRET_KEY') ||
    ''
  )
}

export function corsHeaders(origin = '*'): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, chapa-signature, x-chapa-signature',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  }
}

export async function verifyChapaWebhookSignature(
  rawBody: string,
  headers: Headers
): Promise<boolean> {
  const secret = getWebhookSecret()
  if (!secret) return false

  const xSig = headers.get('x-chapa-signature') || headers.get('X-Chapa-Signature')
  const chapaSig = headers.get('chapa-signature') || headers.get('Chapa-Signature')

  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const signHex = async (message: string) => {
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }

  const expectedPayload = await signHex(rawBody)
  const expectedKey = await signHex(secret)

  const timingSafeEqualHex = (a: string | null, b: string) => {
    if (!a || a.length !== b.length) return false
    const encA = enc.encode(a)
    const encB = enc.encode(b)
    let diff = 0
    for (let i = 0; i < encA.length; i++) diff |= encA[i] ^ encB[i]
    return diff === 0
  }

  return (
    timingSafeEqualHex(xSig, expectedPayload) ||
    timingSafeEqualHex(chapaSig, expectedKey) ||
    timingSafeEqualHex(chapaSig, expectedPayload)
  )
}

/** Drop null/undefined meta — Chapa’s checkout has 500’d on null fields (e.g. table_number). */
function cleanMeta(meta?: Record<string, unknown>): Record<string, string | number | boolean> | undefined {
  if (!meta) return undefined
  const out: Record<string, string | number | boolean> = {}
  for (const [k, v] of Object.entries(meta)) {
    if (v === null || v === undefined) continue
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') out[k] = v
    else out[k] = String(v)
  }
  return Object.keys(out).length ? out : undefined
}

export async function chapaInitialize(params: {
  amount: number
  currency: string
  email: string
  first_name: string
  last_name: string
  phone_number: string
  tx_ref: string
  /** Optional. Prefer same as return_url — a failing callback_url makes Chapa show 500 after a successful pay. */
  callback_url?: string
  return_url: string
  meta?: Record<string, unknown>
}): Promise<{ checkout_url: string; tx_ref: string }> {
  const secret = getChapaSecretKey()
  // Chapa title max ~16 chars; keep description short
  const title = 'Messanta'
  const description = `Order ${params.tx_ref}`.slice(0, 50)
  const meta = cleanMeta(params.meta)

  const payload: Record<string, unknown> = {
    amount: String(params.amount),
    currency: params.currency,
    email: params.email,
    first_name: params.first_name,
    last_name: params.last_name,
    // Must be 09xxxxxxxx / 07xxxxxxxx (10 digits) for checkout prefill
    phone_number: params.phone_number,
    tx_ref: params.tx_ref,
    return_url: params.return_url,
    customization: { title, description },
  }
  // Use a URL that always returns 200 to browsers/crawlers (app success page).
  // Do NOT point this at an API that can 500 — Chapa surfaces that as payment-submit 500.
  if (params.callback_url) payload.callback_url = params.callback_url
  if (meta) payload.meta = meta

  const res = await fetch(`${CHAPA_BASE}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const json = await res.json()
  if (!res.ok || json.status !== 'success' || !json.data?.checkout_url) {
    const msg =
      typeof json.message === 'string'
        ? json.message
        : json.message
          ? JSON.stringify(json.message)
          : `Chapa initialize failed (${res.status})`
    throw new Error(msg)
  }

  return { checkout_url: json.data.checkout_url, tx_ref: params.tx_ref }
}

export async function chapaVerify(txRef: string) {
  const secret = getChapaSecretKey()
  const res = await fetch(`${CHAPA_BASE}/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${secret}` },
  })
  const json = await res.json()
  const paymentStatus = String(json.data?.status || '').toLowerCase()
  const ok = res.ok && json.status === 'success' && paymentStatus === 'success'
  return {
    ok,
    status: paymentStatus || String(json.status || 'unknown'),
    reference: json.data?.reference as string | undefined,
    amount: json.data?.amount != null ? Number(json.data.amount) : undefined,
    currency: json.data?.currency as string | undefined,
    raw: json,
  }
}

/** Normalize Ethiopian mobile to digits starting with 251… (for storage / uniqueness). */
export function normalizeEtPhone(input: string): string {
  const digits = input.replace(/\D/g, '')
  if (digits.startsWith('251') && digits.length >= 12) return digits.slice(0, 12)
  if (digits.startsWith('0') && digits.length >= 10) return `251${digits.slice(1, 10)}`
  if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('7'))) {
    return `251${digits}`
  }
  return digits
}

/**
 * Chapa hosted checkout requires phone_number as 10 digits: 09xxxxxxxx or 07xxxxxxxx.
 * Using 251… causes the field to stay empty on checkout.chapa.com.
 */
export function toChapaPhone(input: string): string {
  const normalized = normalizeEtPhone(input)
  if (normalized.startsWith('251') && normalized.length >= 12) {
    return `0${normalized.slice(3, 12)}`
  }
  const digits = input.replace(/\D/g, '')
  if (digits.startsWith('0') && digits.length >= 10) return digits.slice(0, 10)
  if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('7'))) {
    return `0${digits}`
  }
  return digits.slice(0, 10)
}

/**
 * Chapa Inline.js uses a +251 prefix UI — pass 9xxxxxxxx / 7xxxxxxxx (no leading 0).
 */
export function toInlineMobile(input: string): string {
  const ten = toChapaPhone(input)
  if (/^0[79]\d{8}$/.test(ten)) return ten.slice(1)
  return ten.replace(/\D/g, '').replace(/^251/, '').replace(/^0/, '').slice(0, 9)
}

/**
 * Chapa still requires an email field (guest only enters phone).
 * Use gmail.com so DNS/MX email validators pass — custom domains like
 * orders.messanta.coffee often fail Laravel's `email` / `email:dns` rules.
 */
export function emailFromPhone(phone: string): string {
  const digits = normalizeEtPhone(phone).replace(/\D/g, '') || '0000000000'
  // Unique per phone; receipts may bounce (expected) — payment still works.
  return `messanta.order.${digits}@gmail.com`
}
