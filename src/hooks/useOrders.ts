import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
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

export function useOrdersDashboard() {
  const [orders, setOrders] = useState<OrderWithItems[]>([])
  const [loading, setLoading] = useState(true)
  const hasLoadedOnce = useRef(false)

  const fetchOrders = useCallback(async () => {
    try {
      // Initial load only — never blank the desk on status updates / realtime refresh
      if (!hasLoadedOnce.current) setLoading(true)

      // Keep recent completed orders visible (last 48h) so staff can find them after "Serve"
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

      const [activeRes, completedRes] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .in('status', ['paid', 'accepted', 'preparing', 'ready'])
          .order('created_at', { ascending: false }),
        supabase
          .from('orders')
          .select('*')
          .eq('status', 'completed')
          .gte('updated_at', since)
          .order('updated_at', { ascending: false })
          .limit(100),
      ])

      if (activeRes.error) throw activeRes.error
      if (completedRes.error) throw completedRes.error

      const orderRows = [...(activeRes.data || []), ...(completedRes.data || [])]
      // Dedupe by id (shouldn't overlap, but safe)
      const byId = new Map<string, (typeof orderRows)[0]>()
      for (const row of orderRows) byId.set(row.id, row)
      const uniqueRows = Array.from(byId.values())

      if (!uniqueRows.length) {
        setOrders([])
        return
      }

      const orderIds = uniqueRows.map((o) => o.id)
      const { data: itemRows } = await supabase
        .from('order_items')
        .select('*')
        .in('order_id', orderIds)

      const itemsByOrder = (itemRows || []).reduce(
        (acc, item) => {
          const mapped = mapItem(item)
          if (!acc[mapped.order_id]) acc[mapped.order_id] = []
          acc[mapped.order_id].push(mapped)
          return acc
        },
        {} as Record<string, OrderItem[]>
      )

      setOrders(
        uniqueRows.map((o) => ({
          ...mapOrder(o),
          items: itemsByOrder[o.id] || [],
        }))
      )
    } catch {
      setOrders([])
    } finally {
      hasLoadedOnce.current = true
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchOrders()

    // Unique channel per tab so multiple station tablets don't collide
    const channel = supabase
      .channel(`orders-dashboard-${Math.random().toString(36).slice(2, 9)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          fetchOrders()
        }
      )
      .subscribe()

    // Polling backup — kitchen/barista tablets must pick up Accept even if realtime lags
    const poll = window.setInterval(() => {
      void fetchOrders()
    }, 3000)

    return () => {
      window.clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [fetchOrders])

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
    if (!base || !anon) throw new Error('Supabase is not configured')

    let res: Response
    try {
      res = await fetch(`${base}/functions/v1/staff-advance-order`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${anon}`,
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

    const { data: row, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (error || !row) {
      setOrder(null)
      setLoading(false)
      return
    }

    const { data: items } = await supabase
      .from('order_items')
      .select('*')
      .eq('order_id', orderId)

    setOrder({
      ...mapOrder(row),
      items: (items || []).map(mapItem),
    })
    setLoading(false)
  }, [orderId])

  useEffect(() => {
    setLoading(true)
    load()

    if (!orderId) return

    const channel = supabase
      .channel(`order-${orderId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${orderId}`,
        },
        () => load()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [orderId, load])

  return { order, loading, refetch: load }
}
