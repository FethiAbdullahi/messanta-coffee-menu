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

  const ranked = Array.from(itemQty.entries()).sort((a, b) => b[1].qty - a[1].qty || b[1].amount - a[1].amount)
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

export interface RankedItem {
  name: string
  qty: number
  amount: number
  orders: number
}

export interface HouseTotals {
  orders: number
  itemsSold: number
  sales: number
  tips: number
  collected: number
  ranked: RankedItem[]
  tipsByWaiter: { name: string; amount: number }[]
}

export interface TrendPoint {
  label: string
  sales: number
  tips: number
  qty: number
  orders: number
}

export type TrendGrain = 'hour' | 'day' | 'month'

export function orderTime(order: ReportOrder): number {
  return new Date(order.paid_at || order.created_at).getTime()
}

export function inRange(orders: ReportOrder[], from: Date, to: Date): ReportOrder[] {
  const start = from.getTime()
  const end = to.getTime()
  return orders.filter((order) => {
    const time = orderTime(order)
    return time >= start && time <= end
  })
}

export function shiftRange(from: Date, to: Date): { from: Date; to: Date } {
  const span = Math.max(to.getTime() - from.getTime(), 0)
  const previousTo = new Date(from.getTime() - 1)
  const previousFrom = new Date(previousTo.getTime() - span)
  return { from: previousFrom, to: previousTo }
}

/** Enough history for today, this week, this month, this year, and the matching previous stretch. */
export function booksWindow(
  preset: ReportPreset,
  customFrom: string,
  customTo: string,
  now = new Date()
): { from: Date; to: Date } {
  const from = new Date(now.getFullYear() - 1, 0, 1, 0, 0, 0, 0)
  const to = new Date(now)
  to.setHours(23, 59, 59, 999)
  if (preset === 'custom') {
    const custom = rangeForPreset('custom', customFrom, customTo)
    const previous = shiftRange(custom.from, custom.to)
    if (previous.from < from) from.setTime(previous.from.getTime())
    if (custom.to > to) to.setTime(custom.to.getTime())
  }
  return { from, to }
}

export function houseTotals(orders: ReportOrder[]): HouseTotals {
  const items = new Map<string, { qty: number; amount: number; orders: Set<string> }>()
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
    const seen = new Set<string>()
    for (const item of order.items) {
      itemsSold += item.quantity
      const row = items.get(item.product_name) || { qty: 0, amount: 0, orders: new Set<string>() }
      row.qty += item.quantity
      row.amount += item.line_total
      if (!seen.has(item.product_name)) {
        row.orders.add(order.id)
        seen.add(item.product_name)
      }
      items.set(item.product_name, row)
    }
  }

  const ranked = Array.from(items.entries())
    .map(([name, row]) => ({
      name,
      qty: row.qty,
      amount: row.amount,
      orders: row.orders.size,
    }))
    .sort((a, b) => b.qty - a.qty || b.amount - a.amount)

  return {
    orders: orders.length,
    itemsSold,
    sales,
    tips,
    collected: sales + tips,
    ranked,
    tipsByWaiter: Array.from(tipsByWaiter.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
  }
}

export function grainFor(preset: ReportPreset, from: Date, to: Date): TrendGrain {
  if (preset === 'day') return 'hour'
  if (preset === 'year') return 'month'
  if (preset === 'week' || preset === 'month') return 'day'
  const days = (to.getTime() - from.getTime()) / 86_400_000
  if (days <= 2) return 'hour'
  if (days <= 62) return 'day'
  return 'month'
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function bucketKey(date: Date, grain: TrendGrain): string {
  const y = date.getFullYear()
  const m = date.getMonth()
  const d = date.getDate()
  if (grain === 'month') return `${y}-${pad(m + 1)}`
  if (grain === 'day') return `${y}-${pad(m + 1)}-${pad(d)}`
  return `${y}-${pad(m + 1)}-${pad(d)}-${pad(date.getHours())}`
}

function bucketLabel(date: Date, grain: TrendGrain): string {
  if (grain === 'hour') {
    const hour = date.getHours()
    const suffix = hour < 12 ? 'am' : 'pm'
    const face = hour % 12 === 0 ? 12 : hour % 12
    return `${face}${suffix}`
  }
  if (grain === 'month') {
    return date.toLocaleDateString(undefined, { month: 'short' })
  }
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function trendPoints(
  orders: ReportOrder[],
  grain: TrendGrain,
  from: Date,
  to: Date
): TrendPoint[] {
  const buckets = new Map<string, TrendPoint>()
  const cursor = new Date(from)
  cursor.setMinutes(0, 0, 0)
  if (grain === 'day') cursor.setHours(0, 0, 0, 0)
  if (grain === 'month') {
    cursor.setDate(1)
    cursor.setHours(0, 0, 0, 0)
  }
  const end = to.getTime()
  let guard = 0
  while (cursor.getTime() <= end && guard < 400) {
    const key = bucketKey(cursor, grain)
    if (!buckets.has(key)) {
      buckets.set(key, { label: bucketLabel(cursor, grain), sales: 0, tips: 0, qty: 0, orders: 0 })
    }
    if (grain === 'hour') cursor.setHours(cursor.getHours() + 1)
    else if (grain === 'day') cursor.setDate(cursor.getDate() + 1)
    else cursor.setMonth(cursor.getMonth() + 1)
    guard += 1
  }

  for (const order of orders) {
    const when = new Date(order.paid_at || order.created_at)
    const key = bucketKey(when, grain)
    const point = buckets.get(key)
    if (!point) continue
    point.sales += order.subtotal
    point.tips += order.tip_amount
    point.orders += 1
    point.qty += order.items.reduce((sum, item) => sum + item.quantity, 0)
  }

  return Array.from(buckets.values())
}

export function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return ((current - previous) / previous) * 100
}
