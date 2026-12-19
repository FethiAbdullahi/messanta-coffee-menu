import { supabase } from './supabase'
import { OrderStatus } from '../types/orders'
import { parseTipNote } from './tips'

const PAID: OrderStatus[] = ['paid', 'accepted', 'preparing', 'ready', 'completed']

export type ReportPreset = 'day' | 'week' | 'month' | 'year' | 'custom'

export interface ReportOrder {
  id: string
  order_number: number
  status: string
  subtotal: number
  total: number
  tip_amount: number
  waiter_name: string | null
  paid_at: string | null
  created_at: string
  items: { product_name: string; quantity: number; line_total: number }[]
}

export function rangeForPreset(
  preset: ReportPreset,
  customFrom: string,
  customTo: string
): { from: Date; to: Date; label: string } {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)

  if (preset === 'day') {
    return { from: start, to: end, label: 'Today' }
  }
  if (preset === 'week') {
    const day = start.getDay()
    const mondayOffset = day === 0 ? 6 : day - 1
    start.setDate(start.getDate() - mondayOffset)
    return { from: start, to: end, label: 'This week' }
  }
  if (preset === 'month') {
    start.setDate(1)
    return { from: start, to: end, label: 'This month' }
  }
  if (preset === 'year') {
    start.setMonth(0, 1)
    return { from: start, to: end, label: 'This year' }
  }
  const from = customFrom ? new Date(`${customFrom}T00:00:00`) : start
  const to = customTo ? new Date(`${customTo}T23:59:59`) : end
  return { from, to, label: `${customFrom || 'start'} → ${customTo || 'today'}` }
}

export async function fetchSalesReport(from: Date, to: Date): Promise<ReportOrder[]> {
  const columns =
    'id, order_number, status, subtotal, total, tip_amount, waiter_name, notes, paid_at, created_at, order_items(product_name, quantity, line_total)'
  let { data, error } = await supabase
    .from('orders')
    .select(columns)
    .in('status', PAID)
    .gte('paid_at', from.toISOString())
    .lte('paid_at', to.toISOString())
    .order('paid_at', { ascending: false })

  if (error && /tip_amount|waiter_name|column/i.test(error.message)) {
    const retry = await supabase
      .from('orders')
      .select(
        'id, order_number, status, subtotal, total, notes, paid_at, created_at, order_items(product_name, quantity, line_total)'
      )
      .in('status', PAID)
      .gte('paid_at', from.toISOString())
      .lte('paid_at', to.toISOString())
      .order('paid_at', { ascending: false })
    data = retry.data as typeof data
    error = retry.error
  }

  if (error) throw new Error(error.message)

  return (data || []).map((row) => {
    const record = row as unknown as Record<string, unknown>
    const items = (record.order_items || []) as ReportOrder['items']
    const noted = parseTipNote(record.notes as string | null)
    return {
      id: String(record.id),
      order_number: Number(record.order_number),
      status: String(record.status),
      subtotal: Number(record.subtotal),
      total: Number(record.total),
      tip_amount: Number(record.tip_amount || noted.tipAmount || 0),
      waiter_name: (record.waiter_name as string | null) || noted.waiterName,
      paid_at: (record.paid_at as string | null) ?? null,
      created_at: String(record.created_at),
      items: items.map((item) => ({
        product_name: item.product_name,
        quantity: Number(item.quantity),
        line_total: Number(item.line_total),
      })),
    }
  })
}

export function summarize(orders: ReportOrder[]) {
  const itemQty = new Map<string, { qty: number; amount: number }>()
  const tipsByWaiter = new Map<string, number>()
  let itemsSold = 0
  let sales = 0
  let tips = 0

  for (const order of orders) {
    sales += order.subtotal
    tips += order.tip_amount
    if (order.tip_amount > 0) {
      const name = order.waiter_name?.trim() || 'Unnamed'
      tipsByWaiter.set(name, (tipsByWaiter.get(name) || 0) + order.tip_amount)
    }
    for (const item of order.items) {
      itemsSold += item.quantity
      const prev = itemQty.get(item.product_name) || { qty: 0, amount: 0 }
      prev.qty += item.quantity
      prev.amount += item.line_total
      itemQty.set(item.product_name, prev)
    }
  }

  const ranked = Array.from(itemQty.entries()).sort((a, b) => b[1].qty - a[1].qty)
  const best = ranked[0]
    ? { name: ranked[0][0], qty: ranked[0][1].qty, amount: ranked[0][1].amount }
    : null

  return {
    orders: orders.length,
    itemsSold,
    sales,
    tips,
    collected: sales + tips,
    best,
    ranked: ranked.slice(0, 8).map(([name, stats]) => ({ name, ...stats })),
    tipsByWaiter: Array.from(tipsByWaiter.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
  }
}
