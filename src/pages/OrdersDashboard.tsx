import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Clock,
  ChefHat,
  Bell,
  CheckCircle2,
  Package,
  Loader2,
  RefreshCw,
  CircleDollarSign,
  ArrowRight,
  Receipt,
  Armchair,
  Wifi,
  QrCode,
  Download,
  Eye,
  EyeOff,
  LogOut,
  Lock,
  Coffee,
  Volume2,
  GlassWater,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useOrdersDashboard } from '../hooks/useOrders'
import SalesReportPanel from '../components/SalesReportPanel'
import { useOrdersPassword } from '../hooks/useOrdersPassword'
import { useCategories, useProducts } from '../hooks/useSupabase'
import { OrderItem, OrderStatus, OrderWithItems } from '../types/orders'
import { formatPrice } from '../lib/utils'
import {
  StationId,
  PrepStationId,
  PREP_STATIONS,
  STATION_META,
  filterItemsForStation,
  orderHasStation,
  prepStationsForOrder,
  stepForStation,
  cashierLane,
  cashierStationProgress,
  STATION_STEP_LABEL,
  StationStep,
} from '../lib/orderStations'
import {
  ensureNotifyPermission,
  notifyNewOrder,
  OrderAlertPayload,
  unlockOrderAudio,
} from '../lib/orderNotify'
import { publishStationAlert, subscribeStationAlerts } from '../lib/orderAlertBus'

const COLUMNS: {
  status: OrderStatus
  label: string
  subtitle: string
  icon: typeof Bell
  accent: string
  rail: string
  btn: string
}[] = [
  {
    status: 'paid',
    label: 'Incoming',
    subtitle: 'Paid & waiting',
    icon: Bell,
    accent: 'from-emerald-500/15 to-transparent',
    rail: 'bg-emerald-500',
    btn: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20',
  },
  {
    status: 'accepted',
    label: 'Accepted',
    subtitle: 'Queued',
    icon: CheckCircle2,
    accent: 'from-sky-500/15 to-transparent',
    rail: 'bg-sky-500',
    btn: 'bg-sky-600 hover:bg-sky-700 text-white shadow-sky-600/20',
  },
  {
    status: 'preparing',
    label: 'In progress',
    subtitle: 'Who has started',
    icon: Clock,
    accent: 'from-amber-500/15 to-transparent',
    rail: 'bg-amber-500',
    btn: 'bg-amber-500 hover:bg-amber-600 text-slate-900 shadow-amber-500/25',
  },
  {
    status: 'ready',
    label: 'Ready',
    subtitle: 'Who is ready',
    icon: Package,
    accent: 'from-violet-500/15 to-transparent',
    rail: 'bg-violet-500',
    btn: 'bg-violet-600 hover:bg-violet-700 text-white shadow-violet-600/20',
  },
]

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  paid: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'completed',
}

const ACTION_LABELS: Partial<Record<OrderStatus, string>> = {
  paid: 'Accept',
  accepted: 'Start',
  preparing: 'Mark ready',
  ready: 'Serve & complete',
}

const KITCHEN_COLUMNS = COLUMNS.filter((c) => c.status !== 'paid').map((col) => {
  if (col.status === 'accepted') {
    return { ...col, label: 'Accepted', subtitle: 'Start cooking', icon: Bell }
  }
  if (col.status === 'preparing') {
    return { ...col, label: 'Cooking', subtitle: 'In progress', icon: ChefHat }
  }
  if (col.status === 'ready') {
    return { ...col, label: 'Ready', subtitle: 'Serve guest', icon: Package }
  }
  return col
})

const BARISTA_COLUMNS = COLUMNS.filter((c) => c.status !== 'paid').map((col) => {
  if (col.status === 'accepted') {
    return { ...col, label: 'Accepted', subtitle: 'Start drinks', icon: Bell }
  }
  if (col.status === 'preparing') {
    return { ...col, label: 'Making drinks', subtitle: 'In progress', icon: Coffee }
  }
  if (col.status === 'ready') {
    return { ...col, label: 'Ready', subtitle: 'Serve guest', icon: Package }
  }
  return col
})

const JUICE_COLUMNS = COLUMNS.filter((c) => c.status !== 'paid').map((col) => {
  if (col.status === 'accepted') {
    return { ...col, label: 'Accepted', subtitle: 'Start juice / pastry', icon: Bell }
  }
  if (col.status === 'preparing') {
    return {
      ...col,
      label: 'Making',
      subtitle: 'Juices · mojitos · cakes',
      icon: GlassWater,
    }
  }
  if (col.status === 'ready') {
    return { ...col, label: 'Ready', subtitle: 'Serve guest', icon: Package }
  }
  return col
})

type DeskAlert = OrderAlertPayload & { id: string }

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString('en-ET', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m`
}

function csvEscape(value: string | null | undefined): string {
  const s = String(value ?? '')
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function stamp(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : '—'
}

function OrderCard({
  order,
  onAction,
  loading,
  rail,
  btnClass,
  displayItems,
  stationProgress,
  showActions = true,
  cashier = false,
  boardStatus,
}: {
  order: OrderWithItems
  onAction: (id: string, status: OrderStatus) => void
  loading: string | null
  rail: string
  btnClass: string
  displayItems?: OrderItem[]
  stationProgress?: { label: string; step: StationStep }[]
  showActions?: boolean
  cashier?: boolean
  boardStatus?: OrderStatus
}) {
  const place = boardStatus ?? order.status
  const next = NEXT_STATUS[place]
  const actionLabel = ACTION_LABELS[place]
  const lines = displayItems ?? order.items
  const count = lines.reduce((sum, i) => sum + i.quantity, 0)
  const [showFinance, setShowFinance] = useState(false)
  const [showTimeline, setShowTimeline] = useState(false)

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      onClick={() => {
        if (cashier) {
          if (showFinance) setShowFinance(false)
          return
        }
        setShowTimeline((open) => !open)
      }}
      className={`relative overflow-hidden rounded-2xl border border-white/80 bg-white shadow-lg shadow-slate-900/5 ${
        cashier ? (showFinance ? 'cursor-pointer' : '') : 'cursor-pointer'
      }`}
    >
      <div className={`absolute left-0 top-0 bottom-0 w-1.5 ${rail}`} />
      <div className="pl-4 pr-4 pt-4 pb-3">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-2xl font-display font-bold text-slate-900 tracking-tight">
                #{order.order_number}
              </span>
              {order.order_type === 'takeaway' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-1 text-xs font-sora font-bold text-white shadow-sm">
                  Takeaway
                </span>
              ) : order.table_number != null ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-1 text-xs font-sora font-bold text-white shadow-sm">
                  <Armchair className="h-3.5 w-3.5" />
                  Table {order.table_number}
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-sora font-semibold text-slate-500 uppercase tracking-wider">
                  No table
                </span>
              )}
            </div>
            {cashier && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 font-sora">
                <Clock className="h-3.5 w-3.5" />
                <span>Paid {formatTime(order.paid_at || order.created_at)}</span>
                <span className="text-slate-300">·</span>
                <span>{timeAgo(order.paid_at || order.created_at)}</span>
                <span className="text-slate-300">·</span>
                <span>
                  {count} {count === 1 ? 'item' : 'items'}
                </span>
              </div>
            )}
            {cashier && (order.tip_amount || 0) > 0 && (
              <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-xs font-sora font-semibold text-amber-900">
                Tip {formatPrice(order.tip_amount || 0)} for {order.waiter_name || 'waiter'}
              </p>
            )}
            {cashier && (order.customer_name || order.customer_phone) && (
              <p className="mt-1 text-xs text-slate-600 font-sora truncate">
                {[order.customer_name, order.customer_phone].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          {cashier && (
            <div className="text-right shrink-0">
              <p className="text-lg font-sora font-bold text-slate-900 tabular-nums">
                {formatPrice(order.total)}
              </p>
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                <CircleDollarSign className="h-3 w-3" />
                Paid
              </span>
            </div>
          )}
        </div>

        {cashier && stationProgress && stationProgress.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {stationProgress.map((line) => (
              <span
                key={line.label}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-sora font-semibold ${
                  line.step === 'ready'
                    ? 'border-violet-200 bg-violet-50 text-violet-800'
                    : line.step === 'preparing'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : line.step === 'completed'
                        ? 'border-teal-200 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                {line.label}
                <span className="font-medium opacity-80">{STATION_STEP_LABEL[line.step]}</span>
              </span>
            ))}
          </div>
        )}

        <div className="space-y-2 rounded-xl bg-slate-50/90 border border-slate-100 p-3">
          {lines.map((item) => (
            <div key={item.id} className="flex items-start justify-between gap-3 text-sm">
              <div className="flex items-start gap-2 min-w-0">
                <span className="shrink-0 flex h-6 w-6 items-center justify-center rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700">
                  {item.quantity}
                </span>
                <span className="font-sora font-medium text-slate-800 leading-snug">
                  {item.product_name}
                </span>
              </div>
              {cashier && (
                <span className="shrink-0 text-slate-500 font-medium tabular-nums">
                  {formatPrice(item.line_total)}
                </span>
              )}
            </div>
          ))}
        </div>

        {cashier ? (
          <>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setShowFinance((open) => !open)
              }}
              className="mt-3 text-[11px] font-sora font-semibold uppercase tracking-wider text-teal-700 hover:text-teal-800"
            >
              {showFinance ? 'Hide finance details' : 'Finance / audit details'}
            </button>

            {showFinance && (
              <div className="mt-2 rounded-xl border border-slate-100 bg-white p-3 text-[11px] font-sora text-slate-600 space-y-1.5">
                <p>
                  <span className="text-slate-400">tx_ref</span> ·{' '}
                  <span className="font-mono">{order.tx_ref}</span>
                </p>
                {order.payment_reference && (
                  <p>
                    <span className="text-slate-400">payment ref</span> ·{' '}
                    <span className="font-mono">{order.payment_reference}</span>
                  </p>
                )}
                {order.chapa_ref && (
                  <p>
                    <span className="text-slate-400">chapa</span> ·{' '}
                    <span className="font-mono">{order.chapa_ref}</span>
                  </p>
                )}
                <p>
                  <span className="text-slate-400">channel</span> ·{' '}
                  {order.payment_channel || order.payment_provider || '—'}
                </p>
                {order.customer_email && (
                  <p>
                    <span className="text-slate-400">email</span> · {order.customer_email}
                  </p>
                )}
                <div className="pt-1 border-t border-slate-100 space-y-1">
                  <p>Created · {stamp(order.created_at)}</p>
                  <p>Paid · {stamp(order.paid_at)}</p>
                  <p>Verified · {stamp(order.payment_verified_at)}</p>
                  <p>Accepted · {stamp(order.accepted_at)}</p>
                  <p>Kitchen · {stamp(order.preparing_at)}</p>
                  <p>Ready · {stamp(order.ready_at)}</p>
                  <p>Completed · {stamp(order.completed_at)}</p>
                </div>
              </div>
            )}
          </>
        ) : showTimeline ? (
          <div className="mt-3 space-y-1 text-[11px] font-sora text-slate-500">
            <p>Created · {stamp(order.created_at)}</p>
            <p>Paid · {stamp(order.paid_at)}</p>
            <p>Verified · {stamp(order.payment_verified_at)}</p>
            <p>Accepted · {stamp(order.accepted_at)}</p>
          </div>
        ) : null}
      </div>

      {showActions && next && actionLabel && (
        <div className="px-4 pb-4">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onAction(order.id, next)
            }}
            disabled={Boolean(loading)}
            className={`w-full py-3 rounded-xl font-sora font-semibold text-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2 shadow-md ${btnClass}`}
          >
            {loading === order.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {actionLabel}
            <ArrowRight className="h-4 w-4 opacity-80" />
          </button>
        </div>
      )}
    </motion.article>
  )
}

const OrdersDashboard = () => {
  const { station: stationParam } = useParams<{ station: string }>()
  const station = (stationParam as StationId) || 'cashier'
  const stationValid = Boolean(STATION_META[station])

  const {
    isAuthenticated,
    loading: authLoading,
    signInWithPassword,
    signOut,
  } = useOrdersPassword(stationValid ? station : 'cashier')
  const { orders, loading: ordersLoading, updateOrderStatus, refetch } = useOrdersDashboard(isAuthenticated)
  const { categories } = useCategories()
  const { products } = useProducts()
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [now, setNow] = useState(new Date())
  const [tableFilter, setTableFilter] = useState<number | 'all'>('all')
  const [deskView, setDeskView] = useState<'active' | 'served'>('active')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loginLoading, setLoginLoading] = useState(false)
  const [deskAlert, setDeskAlert] = useState<DeskAlert | null>(null)
  const prevStatusById = useRef<Map<string, OrderStatus>>(new Map())
  const statusPrimed = useRef(false)
  const alertTimer = useRef<number | null>(null)
  const alertedKeys = useRef<Set<string>>(new Set())

  const categoryByProductId = useMemo(() => {
    const catName = new Map(categories.map((c) => [c.id, c.name]))
    const map = new Map<string, string>()
    for (const p of products) {
      const name = catName.get(p.category_id)
      if (name) map.set(p.id, name)
    }
    return map
  }, [categories, products])

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])

  // Unlock sound + notifications on first interaction after unlock
  useEffect(() => {
    if (!isAuthenticated) return
    const arm = () => {
      unlockOrderAudio()
      void ensureNotifyPermission()
      window.removeEventListener('pointerdown', arm)
    }
    window.addEventListener('pointerdown', arm, { once: true })
    return () => window.removeEventListener('pointerdown', arm)
  }, [isAuthenticated])

  useEffect(() => {
    statusPrimed.current = false
    prevStatusById.current = new Map()
    alertedKeys.current = new Set()
  }, [station])

  const showDeskAlert = (payload: OrderAlertPayload) => {
    if (alertTimer.current) window.clearTimeout(alertTimer.current)
    setDeskAlert({ ...payload, id: `${payload.orderNumber}-${Date.now()}` })
    alertTimer.current = window.setTimeout(() => setDeskAlert(null), 12_000)
  }

  const fireStationAlert = (payload: OrderAlertPayload, dedupeKey: string) => {
    if (alertedKeys.current.has(dedupeKey)) return
    alertedKeys.current.add(dedupeKey)
    unlockOrderAudio()
    notifyNewOrder(payload)
    showDeskAlert(payload)
    // Second burst so kitchen/barista tablets cut through café noise
    window.setTimeout(() => {
      unlockOrderAudio()
      notifyNewOrder(payload)
    }, 900)
  }

  const buildAlertPayload = (
    order: OrderWithItems,
    headline: string
  ): OrderAlertPayload => {
    const lines =
      station === 'cashier'
        ? order.items
        : filterItemsForStation(
            order.items,
            station as PrepStationId,
            categoryByProductId
          )
    const summary = lines.slice(0, 4).map((i) => `${i.quantity}× ${i.product_name}`).join(', ') || 'New order'
    const kind =
      order.order_type === 'takeaway'
        ? 'Takeaway'
        : order.table_number != null
          ? `Table ${order.table_number}`
          : 'Dine in'
    return {
      orderNumber: order.order_number,
      stationLabel: STATION_META[station].label,
      customerName: station === 'cashier' ? order.customer_name?.trim() || 'Guest' : kind,
      tableNumber: station === 'cashier' ? order.table_number : null,
      summary,
      headline,
    }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoginLoading(true)
    const result = await signInWithPassword(password)
    setLoginLoading(false)
    if (!result.success) {
      toast.error(result.error || 'Incorrect password')
      return
    }
    unlockOrderAudio()
    void ensureNotifyPermission()
    toast.success(`${STATION_META[station].label} unlocked — sound alerts on`)
    setPassword('')
  }

  const handleAction = async (orderId: string, status: OrderStatus) => {
    unlockOrderAudio()
    setActionLoading(orderId)
    try {
      const before = orders.find((o) => o.id === orderId)
      const targets = before ? prepStationsForOrder(before, categoryByProductId) : []
      await updateOrderStatus(orderId, status, {
        station: station === 'cashier' ? undefined : (station as PrepStationId),
        stations: targets,
      })
      toast.success(status === 'completed' ? 'Served — find it under Served' : 'Order updated')
      if (status === 'completed') setDeskView('served')

      // Ping prep tablets immediately when cashier Accepts
      if (status === 'accepted' && before) {
        let alertTargets = prepStationsForOrder(before, categoryByProductId)
        if (!alertTargets.length) alertTargets = [...PREP_STATIONS]

        for (const target of alertTargets) {
          const lines = filterItemsForStation(
            before.items,
            target,
            categoryByProductId
          )
          publishStationAlert({
            type: 'order-accepted',
            orderId: before.id,
            targetStations: [target],
            alert: {
              orderNumber: before.order_number,
              stationLabel: STATION_META[target].label,
              customerName: before.customer_name?.trim() || 'Guest',
              tableNumber: before.table_number,
              summary:
                lines
                  .slice(0, 4)
                  .map((i) => `${i.quantity}× ${i.product_name}`)
                  .join(', ') ||
                before.items
                  .slice(0, 4)
                  .map((i) => `${i.quantity}× ${i.product_name}`)
                  .join(', ') ||
                'New ticket',
              headline: 'Order accepted — start now',
            },
          })
        }
      }
    } catch (err) {
      toast.error((err as Error).message || 'Could not update order')
    } finally {
      setActionLoading(null)
    }
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await refetch()
    setRefreshing(false)
  }

  const exportFinanceCsv = () => {
    const rows: string[] = [
      [
        'order_number',
        'order_type',
        'table_number',
        'status',
        'tx_ref',
        'payment_reference',
        'chapa_ref',
        'payment_channel',
        'customer_name',
        'customer_phone',
        'customer_email',
        'currency',
        'subtotal',
        'total',
        'item_qty',
        'item_name',
        'unit_price',
        'line_total',
        'created_at',
        'paid_at',
        'payment_verified_at',
        'accepted_at',
        'preparing_at',
        'ready_at',
        'completed_at',
      ].join(','),
    ]

    for (const order of deskView === 'served' ? completedOrders : activeOrders) {
      for (const item of order.items) {
        rows.push(
          [
            order.order_number,
            order.order_type || 'dine_in',
            order.table_number ?? '',
            order.status,
            order.tx_ref,
            order.payment_reference ?? '',
            order.chapa_ref ?? '',
            order.payment_channel ?? order.payment_provider ?? '',
            csvEscape(order.customer_name),
            csvEscape(order.customer_phone),
            csvEscape(order.customer_email),
            order.currency,
            order.subtotal,
            order.total,
            item.quantity,
            csvEscape(item.product_name),
            item.unit_price,
            item.line_total,
            order.created_at,
            order.paid_at ?? '',
            order.payment_verified_at ?? '',
            order.accepted_at ?? '',
            order.preparing_at ?? '',
            order.ready_at ?? '',
            order.completed_at ?? '',
          ].join(',')
        )
      }
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `messanta-finance-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const matchesStation = (order: OrderWithItems) => {
    if (station === 'cashier') return true
    return orderHasStation(order, station as PrepStationId, categoryByProductId)
  }

  const activeStatuses =
    station === 'cashier'
      ? (['paid', 'accepted', 'preparing', 'ready'] as OrderStatus[])
      : (['accepted', 'preparing', 'ready'] as OrderStatus[])

  const activeOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (!matchesStation(o)) return false
        if (station === 'cashier') return activeStatuses.includes(o.status)
        if (o.status === 'completed' || o.status === 'cancelled' || o.status === 'paid') return false
        return stepForStation(o, station as PrepStationId) !== 'completed'
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, station, categoryByProductId]
  )

  const completedOrders = useMemo(
    () =>
      orders
        .filter((o) => {
          if (!matchesStation(o)) return false
          if (station === 'cashier') return o.status === 'completed'
          return stepForStation(o, station as PrepStationId) === 'completed' || o.status === 'completed'
        })
        .sort((a, b) => {
          const ta = new Date(a.completed_at || a.updated_at || a.created_at).getTime()
          const tb = new Date(b.completed_at || b.updated_at || b.created_at).getTime()
          return tb - ta
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [orders, station, categoryByProductId]
  )

  // Detect status transitions so Accept always wakes kitchen / barista
  useEffect(() => {
    if (!isAuthenticated || ordersLoading || !stationValid) return

    if (!statusPrimed.current) {
      for (const o of orders) prevStatusById.current.set(o.id, o.status)
      statusPrimed.current = true
      return
    }

    // Primed while empty — quietly adopt the first real snapshot (no alert spam)
    if (prevStatusById.current.size === 0 && orders.length > 0) {
      for (const o of orders) prevStatusById.current.set(o.id, o.status)
      return
    }

    for (const order of orders) {
      const prev = prevStatusById.current.get(order.id)
      const curr = order.status
      prevStatusById.current.set(order.id, curr)

      if (station === 'cashier') {
        if (curr === 'paid' && prev !== 'paid') {
          fireStationAlert(
            buildAlertPayload(order, 'New paid order'),
            `paid:${order.id}`
          )
        }
        continue
      }

      // Kitchen / barista: fire only on paid → accepted (cashier pressed Accept)
      if (!matchesStation(order)) continue
      if (curr === 'accepted' && prev === 'paid') {
        fireStationAlert(
          buildAlertPayload(order, 'Order accepted — start now'),
          `accepted:${order.id}`
        )
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orders, station, categoryByProductId, isAuthenticated, ordersLoading, stationValid])

  // Cross-tab / cross-device same-browser ping when cashier Accepts
  useEffect(() => {
    if (!isAuthenticated || !stationValid) return
    if (station === 'cashier') return

    return subscribeStationAlerts((msg) => {
      if (msg.type !== 'order-accepted') return
      if (!msg.targetStations.includes(station)) return
      fireStationAlert(msg.alert, `accepted-bus:${msg.orderId}`)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, station, stationValid])

  const filtered = useMemo(() => {
    const source = deskView === 'served' ? completedOrders : activeOrders
    if (tableFilter === 'all') return source
    return source.filter((o) => o.table_number === tableFilter)
  }, [activeOrders, completedOrders, deskView, tableFilter])

  const stationColumns = useMemo(() => {
    if (station === 'cashier') return COLUMNS
    if (station === 'kitchen') return KITCHEN_COLUMNS
    if (station === 'juice') return JUICE_COLUMNS
    return BARISTA_COLUMNS
  }, [station])

  const tablesInPlay = useMemo(() => {
    const set = new Set<number>()
    const source = deskView === 'served' ? completedOrders : activeOrders
    source.forEach((o) => {
      if (o.table_number != null) set.add(o.table_number)
    })
    return Array.from(set).sort((a, b) => a - b)
  }, [activeOrders, completedOrders, deskView])

  const incomingCount = activeOrders.filter((o) =>
    station === 'cashier' ? o.status === 'paid' : stepForStation(o, station as PrepStationId) === 'accepted'
  ).length
  const readyCount = activeOrders.filter((o) =>
    station === 'cashier'
      ? cashierLane(o, categoryByProductId) === 'ready'
      : stepForStation(o, station as PrepStationId) === 'ready'
  ).length
  const servedCount = completedOrders.length
  const stationMeta = stationValid ? STATION_META[station] : STATION_META.cashier

  const cardItems = (order: OrderWithItems) => {
    if (station === 'cashier') return undefined
    return filterItemsForStation(
      order.items,
      station as PrepStationId,
      categoryByProductId
    )
  }

  const cardProgress = (order: OrderWithItems) => {
    if (station !== 'cashier' || order.status === 'paid') return undefined
    const lines = cashierStationProgress(order, categoryByProductId)
    return lines.length ? lines : undefined
  }

  if (!stationValid) {
    return <Navigate to="/orders/cashier" replace />
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#f3f6f7] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-teal-600" />
      </div>
    )
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden bg-[#eef3f4]">
        <div
          className="absolute inset-0 bg-cover bg-center scale-105 opacity-35"
          style={{ backgroundImage: "url('/messanta-hero.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-br from-white/90 via-[#eef6f5]/92 to-[#dceae8]/95" />
        <div className="absolute -top-24 -left-24 h-72 w-72 rounded-full bg-teal-300/30 blur-3xl" />
        <div className="absolute -bottom-20 -right-16 h-80 w-80 rounded-full bg-cyan-400/20 blur-3xl" />

        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 w-full max-w-[420px]"
        >
          <div className="text-center mb-10">
            <div className="mx-auto w-fit rounded-[2rem] bg-black p-6 sm:p-7 shadow-2xl shadow-slate-900/30 ring-1 ring-white/10">
              <img
                src="/messenta-admin-logo.png"
                alt="Messanta Coffee"
                className="h-28 sm:h-32 w-auto object-contain"
              />
            </div>
            <h1 className="mt-6 text-3xl font-display font-bold text-slate-900 tracking-tight">
              Messanta
            </h1>
            <p className="mt-2 text-sm font-sora tracking-[0.18em] uppercase text-teal-700/80">
              {stationMeta.label} desk
            </p>
          </div>

          <div className="rounded-[1.75rem] border border-white/70 bg-white/85 backdrop-blur-xl p-8 shadow-2xl shadow-teal-900/10">
            <p className="text-center text-slate-500 text-sm font-sora mb-6 flex items-center justify-center gap-2">
              <Lock className="h-4 w-4" />
              Enter the {stationMeta.label} password
            </p>

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label className="block text-xs font-sora font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-4 py-3.5 rounded-2xl border border-slate-200 bg-white text-slate-900 font-sora focus:outline-none focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 pr-12"
                    placeholder="••••••••••••"
                    required
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-teal-600 to-cyan-600 text-white font-sora font-bold tracking-wide hover:from-teal-500 hover:to-cyan-500 transition-all shadow-lg shadow-teal-600/25 disabled:opacity-50"
              >
                {loginLoading ? 'Unlocking…' : 'Enter Order Desk'}
              </button>
            </form>
          </div>
        </motion.div>
      </div>
    )
  }

  if (ordersLoading) {
    return (
      <div className="min-h-screen bg-[#f3f6f7] flex items-center justify-center">
        <div className="text-center">
          <div className="mx-auto mb-4 w-fit rounded-3xl bg-black p-4 shadow-lg animate-pulse">
            <img src="/messenta-admin-logo.png" alt="" className="h-16 w-auto object-contain" />
          </div>
          <p className="text-slate-500 font-sora text-sm">Loading order desk…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#f3f6f7] text-slate-900 relative overflow-x-hidden">
      <AnimatePresence>
        {actionLoading && (
          <motion.div
            key="orders-action-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/20"
            aria-busy="true"
            aria-live="polite"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="rounded-[2rem] bg-black p-6 sm:p-7 shadow-2xl shadow-slate-900/40 ring-1 ring-white/10"
            >
              <img
                src="/messenta-admin-logo.png"
                alt="Messanta"
                className="h-20 sm:h-24 w-auto object-contain animate-pulse"
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {deskAlert && (
          <motion.div
            key={deskAlert.id}
            initial={{ opacity: 0, y: -40, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.98 }}
            className="fixed top-4 left-4 right-4 z-[110] mx-auto max-w-xl"
            role="alert"
          >
            <div className="rounded-3xl border-2 border-amber-300 bg-amber-50 shadow-2xl shadow-amber-900/20 overflow-hidden">
              <div className="bg-amber-500 px-5 py-3 flex items-center justify-between gap-3">
                <p className="font-sora font-bold text-slate-900 text-sm sm:text-base">
                  {deskAlert.headline || 'New order'}
                </p>
                <button
                  type="button"
                  onClick={() => setDeskAlert(null)}
                  className="rounded-full bg-black/10 px-3 py-1 text-xs font-sora font-semibold text-slate-900"
                >
                  Dismiss
                </button>
              </div>
              <div className="px-5 py-4 space-y-1">
                <p className="text-2xl font-display font-bold text-slate-900">
                  {deskAlert.customerName || 'Guest'}
                  {deskAlert.tableNumber != null ? (
                    <span className="text-lg text-slate-600 font-sora font-semibold">
                      {' '}
                      · Table {deskAlert.tableNumber}
                    </span>
                  ) : null}
                </p>
                <p className="text-sm font-sora text-slate-600">
                  Order #{deskAlert.orderNumber}
                </p>
                <p className="text-base font-sora font-semibold text-slate-800 pt-1">
                  {deskAlert.summary}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/4 h-[28rem] w-[28rem] rounded-full bg-teal-200/35 blur-3xl" />
        <div className="absolute top-1/3 -right-20 h-[24rem] w-[24rem] rounded-full bg-cyan-200/25 blur-3xl" />
      </div>

      <header className="sticky top-0 z-40 border-b border-white/60 bg-white/75 backdrop-blur-2xl shadow-sm shadow-slate-900/5">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="rounded-2xl bg-black p-2.5 shadow-md">
              <img src="/messenta-admin-logo.png" alt="Messanta" className="h-10 w-auto object-contain" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-display font-bold text-slate-900 leading-tight">
                {stationMeta.label}
              </h1>
              <p className="text-[11px] text-teal-700/80 font-sora tracking-[0.16em] uppercase">
                Dedicated station · live
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-100 px-3 py-1.5 text-xs font-sora font-semibold text-emerald-700">
              <Wifi className="h-3.5 w-3.5" />
              Live
            </span>
            <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-100 px-3 py-1.5 text-xs font-sora font-semibold text-amber-800">
              <Volume2 className="h-3.5 w-3.5" />
              Alerts on
            </span>
            <span className="text-xs text-slate-500 font-sora tabular-nums hidden md:inline">
              {now.toLocaleTimeString('en-ET', { hour: '2-digit', minute: '2-digit' })}
            </span>
            {station === 'cashier' && (
              <>
                <Link
                  to="/print/table-qrs"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-sora text-slate-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
                >
                  <QrCode className="h-4 w-4" />
                  <span className="hidden sm:inline">Table QRs</span>
                </Link>
                <button
                  onClick={exportFinanceCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-sora text-slate-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
                  title="Export active paid orders for finance"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden sm:inline">Finance CSV</span>
                </button>
              </>
            )}
            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-sora text-slate-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-sora text-slate-600 hover:bg-white border border-transparent hover:border-slate-200 transition-all"
              title="Lock order desk"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Lock</span>
            </button>
          </div>
        </div>
      </header>

      <div className="relative max-w-[1600px] mx-auto px-4 sm:px-6 py-8">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-8 rounded-[2rem] overflow-hidden border border-white/70 bg-gradient-to-br from-slate-900 via-slate-800 to-teal-900 text-white shadow-xl shadow-slate-900/20"
        >
          <div className="relative p-6 sm:p-8">
            <div className="absolute inset-0 opacity-30 bg-[radial-gradient(circle_at_85%_20%,rgba(45,212,191,0.45),transparent_40%)]" />
            <div className="relative flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
              <div>
                <p className="text-teal-200/90 text-xs font-sora uppercase tracking-[0.2em] mb-2">
                  {stationMeta.blurb}
                </p>
                <h2 className="text-3xl sm:text-4xl font-display font-bold tracking-tight">
                  {stationMeta.label}
                </h2>
                <p className="mt-2 text-slate-300 font-sora text-sm max-w-xl">
                  {station === 'cashier'
                    ? 'Incoming paid orders land here. Accept sends food to kitchen, hot/cold drinks to barista, and cakes/juices/mojitos/shakes to juice & pastry.'
                    : station === 'kitchen'
                      ? 'Food tickets appear only after the cashier accepts. Start → Mark ready → Serve & complete.'
                      : station === 'juice'
                        ? 'Cakes, pastries, smoothies, juices, mojitos, lemonades, and healthy shakes appear after Accept.'
                        : 'Hot drinks and cold drinks appear only after the cashier accepts. Start → Mark ready → Serve & complete.'}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full lg:w-auto">
                {[
                  { label: 'Active', value: activeOrders.length, icon: Receipt },
                  {
                    label: station === 'cashier' ? 'Incoming' : 'To start',
                    value: incomingCount,
                    icon: Bell,
                  },
                  { label: 'Ready', value: readyCount, icon: Package },
                  { label: 'Served', value: servedCount, icon: CheckCircle2 },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl bg-white/10 border border-white/10 px-4 py-3 backdrop-blur-sm min-w-[7rem]"
                  >
                    <stat.icon className="h-4 w-4 text-teal-200 mb-2" />
                    <p className="text-2xl font-sora font-bold tabular-nums">{stat.value}</p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-300 font-sora">
                      {stat.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </motion.section>

        <div className="mb-4 flex gap-2">
          <button
            type="button"
            onClick={() => setDeskView('active')}
            className={`px-4 py-2 rounded-full text-sm font-sora font-semibold border transition-all ${
              deskView === 'active'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            Active board
          </button>
          <button
            type="button"
            onClick={() => setDeskView('served')}
            className={`px-4 py-2 rounded-full text-sm font-sora font-semibold border transition-all ${
              deskView === 'served'
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            Served ({servedCount})
          </button>
        </div>

        <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setTableFilter('all')}
            className={`shrink-0 px-4 py-2 rounded-full text-sm font-sora font-medium border transition-all ${
              tableFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            All tables
          </button>
          {tablesInPlay.map((n) => (
            <button
              key={n}
              onClick={() => setTableFilter(n)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-sora font-medium border transition-all ${
                tableFilter === n
                  ? 'bg-teal-600 text-white border-teal-600 shadow-md shadow-teal-600/20'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              <Armchair className="h-3.5 w-3.5" />
              Table {n}
            </button>
          ))}
        </div>

        {deskView === 'served' ? (
          <section className="rounded-[1.5rem] border border-white bg-white/90 p-4 sm:p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-sora font-bold text-slate-900">Served orders</h3>
                <p className="text-xs text-slate-500 font-sora">
                  Completed in the last 48 hours — still available for lookup and finance export
                </p>
              </div>
              <span className="tabular-nums rounded-full bg-teal-700 text-white text-xs font-bold px-2.5 py-1">
                {filtered.length}
              </span>
            </div>
            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 py-16 text-center text-slate-400 font-sora text-sm">
                No served orders in the last 48 hours
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                <AnimatePresence mode="popLayout">
                  {filtered.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onAction={handleAction}
                      loading={actionLoading}
                      rail="bg-teal-600"
                      btnClass="bg-teal-600 text-white"
                      displayItems={cardItems(order)}
                      stationProgress={cardProgress(order)}
                      showActions={false}
                      cashier={station === 'cashier'}
                    />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </section>
        ) : (
        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5 ${
            station === 'cashier' ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
          }`}
        >
          {stationColumns.map((col) => {
            const colOrders = filtered.filter((o) =>
              station === 'cashier'
                ? cashierLane(o, categoryByProductId) === col.status
                : stepForStation(o, station as PrepStationId) === col.status
            )
            // Cashier only Accepts; kitchen/barista run Start → Ready → Serve
            const canActOnColumn =
              station === 'cashier' ? col.status === 'paid' : true
            return (
              <section key={col.status} className="min-h-[280px]">
                <div
                  className={`mb-3 rounded-2xl border border-white bg-gradient-to-r ${col.accent} bg-white/90 px-4 py-3 shadow-sm`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <col.icon className="h-4 w-4 text-slate-700" />
                      <div>
                        <h3 className="font-sora font-bold text-slate-900 text-sm">{col.label}</h3>
                        <p className="text-[11px] text-slate-500 font-sora">{col.subtitle}</p>
                      </div>
                    </div>
                    <span className="tabular-nums rounded-full bg-slate-900 text-white text-xs font-bold px-2.5 py-1">
                      {colOrders.length}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <AnimatePresence mode="popLayout">
                    {colOrders.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-white/50 py-12 text-center text-slate-400 font-sora text-sm">
                        Empty
                      </div>
                    ) : (
                      colOrders.map((order) => (
                        <OrderCard
                          key={order.id}
                          order={order}
                          onAction={handleAction}
                          loading={actionLoading}
                          rail={col.rail}
                          btnClass={col.btn}
                          displayItems={cardItems(order)}
                          stationProgress={cardProgress(order)}
                          showActions={canActOnColumn}
                          cashier={station === 'cashier'}
                          boardStatus={
                            station === 'cashier'
                              ? cashierLane(order, categoryByProductId)
                              : stepForStation(order, station as PrepStationId)
                          }
                        />
                      ))
                    )}
                  </AnimatePresence>
                </div>
              </section>
            )
          })}
        </div>
        )}

        {station === 'cashier' && (
          <div className="mt-8">
            <SalesReportPanel />
          </div>
        )}

        <p className="mt-10 text-center text-[11px] text-slate-400 font-sora tracking-wide">
          Messanta Coffee · {stationMeta.label} · bookmark this page on this tablet
        </p>
      </div>

    </div>
  )
}

export default OrdersDashboard
