import crypto from 'node:crypto'

const CHAPA_BASE = 'https://api.chapa.co/v1'

export function getChapaSecretKey(): string {
  const key = process.env.CHAPA_SECRET_KEY || ''
  if (!key) throw new Error('CHAPA_SECRET_KEY is not configured')
  return key
}

export function isChapaSecretConfigured(): boolean {
  return Boolean(process.env.CHAPA_SECRET_KEY)
}

/** Verify Chapa webhook HMAC (x-chapa-signature or chapa-signature). */
export function verifyChapaWebhookSignature(
  rawBody: string,
  headers: Record<string, string | string[] | undefined>
): boolean {
  const secret =
    process.env.CHAPA_WEBHOOK_SECRET || process.env.CHAPA_SECRET_KEY || ''
  if (!secret) return false

  const pick = (name: string) => {
    const v = headers[name] ?? headers[name.toLowerCase()]
    return Array.isArray(v) ? v[0] : v
  }

  const xSig = pick('x-chapa-signature')
  const chapaSig = pick('chapa-signature')

  const expectedPayload = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  const expectedKey = crypto.createHmac('sha256', secret).update(secret).digest('hex')

  const ok = (sig: string | undefined, expected: string) => {
    if (!sig) return false
    try {
      const a = Buffer.from(sig)
      const b = Buffer.from(expected)
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    } catch {
      return false
    }
  }

  return ok(xSig, expectedPayload) || ok(chapaSig, expectedKey) || ok(chapaSig, expectedPayload)
}

export type ChapaInitResult = {
  checkout_url: string
  tx_ref: string
}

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
  phone_number?: string
  tx_ref: string
  callback_url: string
  return_url: string
  meta?: Record<string, unknown>
}): Promise<ChapaInitResult> {
  const secret = getChapaSecretKey()
  const meta = cleanMeta(params.meta)
  const payload: Record<string, unknown> = {
    amount: String(params.amount),
    currency: params.currency,
    email: params.email,
    first_name: params.first_name,
    last_name: params.last_name,
    phone_number: params.phone_number,
    tx_ref: params.tx_ref,
    callback_url: params.callback_url,
    return_url: params.return_url,
    customization: {
      title: 'Messanta',
      description: `Order ${params.tx_ref}`.slice(0, 50),
    },
  }
  if (meta) payload.meta = meta

  const res = await fetch(`${CHAPA_BASE}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secret}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const json = (await res.json()) as {
    status?: string
    message?: string
    data?: { checkout_url?: string }
  }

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

export async function chapaVerify(txRef: string): Promise<{
  ok: boolean
  status: string
  reference?: string
  amount?: number
  currency?: string
  raw: unknown
}> {
  const secret = getChapaSecretKey()
  const res = await fetch(`${CHAPA_BASE}/transaction/verify/${encodeURIComponent(txRef)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${secret}` },
  })
  const json = (await res.json()) as {
    status?: string
    data?: {
      status?: string
      reference?: string
      amount?: number | string
      currency?: string
      charge?: string
    }
  }

  const paymentStatus = String(json.data?.status || '').toLowerCase()
  const ok = res.ok && json.status === 'success' && paymentStatus === 'success'

  return {
    ok,
    status: paymentStatus || String(json.status || 'unknown'),
    reference: json.data?.reference,
    amount: json.data?.amount != null ? Number(json.data.amount) : undefined,
    currency: json.data?.currency,
    raw: json,
  }
}
