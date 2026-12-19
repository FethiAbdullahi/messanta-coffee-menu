import { supabase } from './supabase'
import { CartItem, OrderWithItems } from '../types/orders'
import { parseTipNote } from './tips'

function mapOrderRow(order: Record<string, unknown>, items: OrderWithItems['items']): OrderWithItems {
  return {
    ...(order as unknown as OrderWithItems),
    subtotal: Number(order.subtotal),
    total: Number(order.total),
    tip_amount: Number(order.tip_amount || parseTipNote(order.notes as string | null).tipAmount || 0),
    waiter_name:
      (order.waiter_name as string | null) ||
      parseTipNote(order.notes as string | null).waiterName,
    table_number: order.table_number != null ? Number(order.table_number) : null,
    order_type: order.order_type === 'takeaway' ? 'takeaway' : 'dine_in',
    items,
  }
}

const PAID_STATUSES = new Set([
  'paid',
  'accepted',
  'preparing',
  'ready',
  'completed',
])

/** True only when DB says paid — never from a client-side assumption. */
export function isOrderPaid(order: { status: string; paid_at?: string | null }): boolean {
  return PAID_STATUSES.has(order.status) && Boolean(order.paid_at)
}

function functionsBaseUrl(): string {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '')
  if (!url) throw new Error('VITE_SUPABASE_URL is not configured')
  return `${url}/functions/v1`
}

async function callEdgeFunction<T>(
  name: string,
  options?: { method?: string; body?: unknown; query?: string }
): Promise<T> {
  const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string
  const method = options?.method || 'POST'
  const qs = options?.query ? `?${options.query}` : ''
  const res = await fetch(`${functionsBaseUrl()}/${name}${qs}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${anon}`,
      apikey: anon,
    },
    body: options?.body != null ? JSON.stringify(options.body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status})`)
  }
  return json as T
}

export async function createOrder(
  items: CartItem[],
  options?: {
    tableNumber?: number | null
    orderType?: 'dine_in' | 'takeaway'
    notes?: string | null
    customerName?: string | null
    customerPhone?: string | null
    customerEmail?: string | null
    waiterName?: string | null
    tipAmount?: number
  }
): Promise<OrderWithItems> {
  if (items.length === 0) {
    throw new Error('Cart is empty')
  }

  const tipAmount = Math.round(Math.max(0, options?.tipAmount || 0) * 100) / 100
  const orderType = options?.orderType === 'takeaway' ? 'takeaway' : 'dine_in'
  const tableNumber =
    orderType === 'dine_in' &&
    options?.tableNumber != null &&
    options.tableNumber >= 1 &&
    options.tableNumber <= 99
      ? options.tableNumber
      : null

  if (orderType === 'dine_in' && tableNumber == null) {
    throw new Error('NO_SERVICE_CONTEXT')
  }

  const { data, error } = await supabase.rpc('place_customer_order', {
    p_payload: {
      items: items.map((item) => ({
        product_id: item.productId,
        quantity: item.quantity,
      })),
      table_number: tableNumber,
      order_type: orderType,
      notes: options?.notes ?? null,
      customer_name: options?.customerName ?? null,
      customer_phone: options?.customerPhone ?? null,
      customer_email: options?.customerEmail ?? null,
      waiter_name: options?.waiterName ?? null,
      tip_amount: tipAmount,
    },
  })

  if (error || !data) {
    throw new Error(error?.message || 'Failed to create order')
  }

  const order = data as Record<string, unknown>
  const insertedItems = (Array.isArray(order.items) ? order.items : []) as OrderWithItems['items']
  return mapOrderRow(order, insertedItems.map((item) => ({
    ...item,
    unit_price: Number(item.unit_price),
    line_total: Number(item.line_total),
  })))
}

export async function fetchOrderWithItems(orderId: string): Promise<OrderWithItems | null> {
  const { data, error } = await supabase.rpc('customer_order', { p_order_id: orderId })
  const order = data as Record<string, unknown> | null
  if (error || !order) return null

  const items = (Array.isArray(order.items) ? order.items : []) as OrderWithItems['items']
  return mapOrderRow(
    order,
    items.map((item) => ({
      ...item,
      unit_price: Number(item.unit_price),
      line_total: Number(item.line_total),
    }))
  )
}

/**
 * Explicit test-only simulate — blocked for browsers.
 * RPC is service_role only after migration 008; do not enable on production.
 */
export async function simulatePayment(_orderId: string): Promise<void> {
  if (!isPaymentSimulateAllowed()) {
    throw new Error('Payment simulation is disabled')
  }
  throw new Error(
    'simulate_order_payment is service_role only. Use Chapa TEST checkout — never fake paid in production.'
  )
}

/** Start Chapa via Supabase Edge Function (secret key never leaves Supabase). */
export async function startChapaCheckout(input: {
  orderId: string
  phone: string
  firstName?: string
  lastName?: string
  mode?: 'inline' | 'hosted'
}): Promise<{
  mode: 'inline' | 'hosted'
  checkout_url?: string
  tx_ref: string
  order_id: string
  amount?: string
  currency?: string
  mobile?: string
  phone?: string
  callback_url?: string
  return_url?: string
}> {
  const json = await callEdgeFunction<{
    mode?: 'inline' | 'hosted'
    checkout_url?: string
    tx_ref: string
    order_id: string
    amount?: string
    currency?: string
    mobile?: string
    phone?: string
    callback_url?: string
    return_url?: string
    error?: string
  }>('chapa-initialize', {
    body: {
      orderId: input.orderId,
      phone: input.phone,
      firstName: input.firstName || 'Guest',
      lastName: input.lastName || 'Customer',
      mode: input.mode || 'hosted',
      returnOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
    },
  })
  return {
    mode: json.mode || (json.checkout_url ? 'hosted' : 'inline'),
    ...json,
  }
}

/** Ask Supabase Edge Function to verify with Chapa; only true if payment confirmed. */
export async function verifyChapaReturn(orderId: string, txRef?: string): Promise<boolean> {
  try {
    const params = new URLSearchParams()
    if (orderId) params.set('order_id', orderId)
    if (txRef) params.set('tx_ref', txRef)
    const json = await callEdgeFunction<{ paid?: boolean }>('chapa-verify', {
      method: 'GET',
      query: params.toString(),
    })
    return Boolean(json.paid)
  } catch {
    return false
  }
}

export function isPaymentSimulateAllowed(): boolean {
  return String(import.meta.env.VITE_ALLOW_PAYMENT_SIMULATE || '') === 'true'
}

/** Checkout is always routed through Supabase Edge Functions. */
export function isChapaConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY)
}

export function isChapaCheckoutReady(): boolean {
  return isChapaConfigured()
}
