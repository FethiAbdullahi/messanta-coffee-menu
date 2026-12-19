import { useState, useEffect, useCallback, useRef } from 'react'
import { staffSupabase, supabase } from '../lib/supabase'
import { Order, OrderItem, OrderStatus, OrderWithItems } from '../types/orders'
import { parseTipNote } from '../lib/tips'
import { PrepStationId, readStationProgress } from '../lib/orderStations'

function mapOrder(row: Record<string, unknown>): Order {
  return {
    ...(row as unknown as Order),
    subtotal: Number(row.subtotal),
    total: Number(row.total),
    tip_amount: Number(row.tip_amount || parseTipNote(row.notes as string | null).tipAmount || 0),
    waiter_name:
      (row.waiter_name as string | null) || parseTipNote(row.notes as string | null).waiterName,
    table_number: row.table_number != null ? Number(row.table_number) : null,
    order_type: row.order_type === 'takeaway' ? 'takeaway' : 'dine_in',
    station_progress: readStationProgress(row.station_progress),
  }
}

function mapItem(row: Record<string, unknown>): OrderItem {
  return {
    ...(row as unknown as OrderItem),
    unit_price: Number(row.unit_price),
    line_total: Number(row.line_total),
  }
}

export function useStaffCheck() {
  const [isStaff, setIsStaff] = useState(false)
  const [loading, setLoading] = useState(true)

  const check = useCallback(async () => {
    try {
      const { data, error } = await supabase.rpc('is_staff')
      if (error) throw error
      setIsStaff(Boolean(data))
    } catch {
      setIsStaff(false)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    check()
  }, [check])

  return { isStaff, loading, recheck: check }
}

export function useOrdersDashboard(enabled = true) {
  const [orders, setOrders] = useState<OrderWithItems[]>([])
  const [loading, setLoading] = useState(true)
  const hasLoadedOnce = useRef(false)

  const fetchOrders = useCallback(async () => {
    try {
      if (!hasLoadedOnce.current) setLoading(true)

      const { data, error } = await staffSupabase.rpc('desk_orders')
      if (error) throw error

      const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[]
      setOrders(
        rows.map((row) => ({
          ...mapOrder(row),
          items: (Array.isArray(row.items) ? row.items : []).map((item) =>
            mapItem(item as Record<string, unknown>)
          ),
        }))
      )
    } catch {
      if (!hasLoadedOnce.current) setOrders([])
    } finally {
      hasLoadedOnce.current = true
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!enabled) return

    void fetchOrders()

    // Orders are not publicly readable, so the desk polls its signed-in account.
    const poll = window.setInterval(() => {
      void fetchOrders()
    }, 3000)

    return () => {
      window.clearInterval(poll)
    }
  }, [fetchOrders, enabled])

  const updateOrderStatus = async (
    orderId: string,
    status: OrderStatus,
    scope?: { station?: PrepStationId; stations?: PrepStationId[] }
  ) => {
    // Desk uses anon key + password gate — direct UPDATE is blocked by RLS.
    // Edge Function (service role) advances kitchen statuses on production.
    const base = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(
      /\/$/,
      ''
    )
    const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string
    const { data: sessionData } = await staffSupabase.auth.getSession()
    const accessToken = sessionData.session?.access_token
    if (!base || !anon || !accessToken) throw new Error('Sign in on this station is required')

    let res: Response
    try {
      res = await fetch(`${base}/functions/v1/staff-advance-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          apikey: anon,
        },
        body: JSON.stringify({
          orderId,
          status,
          station: scope?.station,
          stations: scope?.stations,
        }),
      })
    } catch {
      throw new Error('Could not reach order service — check connection and try again')
    }

    const payload = (await res.json().catch(() => ({}))) as {
      error?: string
      order?: unknown
    }

    if (!res.ok || !payload.order) {
      throw new Error(payload.error || `Could not update order (${res.status})`)
    }

    await fetchOrders()
  }

  return { orders, loading, updateOrderStatus, refetch: fetchOrders }
}

export function useOrder(orderId: string | undefined) {
  const [order, setOrder] = useState<OrderWithItems | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!orderId) {
      setOrder(null)
      setLoading(false)
      return
    }

    const { data, error } = await supabase.rpc('customer_order', { p_order_id: orderId })
    const row = data as Record<string, unknown> | null

    if (error || !row) {
      setOrder(null)
      setLoading(false)
      return
    }

    setOrder({
      ...mapOrder(row),
      items: (Array.isArray(row.items) ? row.items : []).map((item) =>
        mapItem(item as Record<string, unknown>)
      ),
    })
    setLoading(false)
  }, [orderId])

  useEffect(() => {
    setLoading(true)
    load()

    if (!orderId) return

    const poll = window.setInterval(() => {
      void load()
    }, 4000)

    return () => {
      window.clearInterval(poll)
    }
  }, [orderId, load])

  return { order, loading, refetch: load }
}
