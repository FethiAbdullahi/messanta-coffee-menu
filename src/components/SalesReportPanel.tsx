import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { formatPrice } from '../lib/utils'
import { downloadTextPdf } from '../lib/simplePdf'
import {
  ReportOrder,
  ReportPreset,
  fetchSalesReport,
  rangeForPreset,
  summarize,
} from '../lib/salesReport'

const PRESETS: { id: ReportPreset; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'year', label: 'Year' },
  { id: 'custom', label: 'Custom' },
]

const CLOSE_TITLE: Record<ReportPreset, string> = {
  day: 'Daily close',
  week: 'Weekly close',
  month: 'Monthly close',
  year: 'Yearly close',
  custom: 'Custom close',
}

export default function SalesReportPanel() {
  const [preset, setPreset] = useState<ReportPreset>('day')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [waiter, setWaiter] = useState('all')
  const [orders, setOrders] = useState<ReportOrder[]>([])
  const [loading, setLoading] = useState(true)

  const range = useMemo(
    () => rangeForPreset(preset, fromDate, toDate),
    [preset, fromDate, toDate]
  )

  useEffect(() => {
    let cancelled = false
    const from = range.from
    const to = range.to

    const load = (quiet: boolean) => {
      if (!quiet) setLoading(true)
      fetchSalesReport(from, to)
        .then((rows) => {
          if (!cancelled) setOrders(rows)
        })
        .catch((err) => {
          if (!cancelled && !quiet) toast.error((err as Error).message || 'Could not load report')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }

    load(false)

    const channel = supabase
      .channel(`sales-close-${Math.random().toString(36).slice(2, 9)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => load(true)
      )
      .subscribe()

    const poll = window.setInterval(() => load(true), 3000)

    return () => {
      cancelled = true
      window.clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [range.from.getTime(), range.to.getTime()])

  const waiters = useMemo(() => {
    const names = new Set<string>()
    orders.forEach((order) => {
      if (order.waiter_name?.trim()) names.add(order.waiter_name.trim())
    })
    return Array.from(names).sort()
  }, [orders])

  const filtered = useMemo(() => {
    if (waiter === 'all') return orders
    return orders.filter((order) => (order.waiter_name || '').trim() === waiter)
  }, [orders, waiter])

  const stats = useMemo(() => summarize(filtered), [filtered])

  const downloadPdf = () => {
    const lines = [
      `Period: ${range.label}`,
      `From ${range.from.toLocaleString()} to ${range.to.toLocaleString()}`,
      waiter === 'all' ? 'Waiter: all' : `Waiter: ${waiter}`,
      '',
      `Paid orders: ${stats.orders}`,
      `Items sold: ${stats.itemsSold}`,
      `Item sales: ${formatPrice(stats.sales)}`,
      `Tips: ${formatPrice(stats.tips)}`,
      `Collected (items + tips): ${formatPrice(stats.collected)}`,
      stats.best
        ? `Best selling item: ${stats.best.name} (${stats.best.qty} sold, ${formatPrice(stats.best.amount)})`
        : 'Best selling item: none',
      '',
      'Tips by waiter',
      ...(stats.tipsByWaiter.length
        ? stats.tipsByWaiter.map((row) => `${row.name}: ${formatPrice(row.amount)}`)
        : ['No tips in this period']),
      '',
      'Top items',
      ...stats.ranked.map(
        (row) => `${row.name}: ${row.qty} sold, ${formatPrice(row.amount)}`
      ),
      '',
      'Orders',
      ...filtered.map((order) => {
        const when = new Date(order.paid_at || order.created_at).toLocaleString()
        const tip = order.tip_amount > 0 ? ` tip ${formatPrice(order.tip_amount)} (${order.waiter_name})` : ''
        return `#${order.order_number} ${when} items ${formatPrice(order.subtotal)}${tip}`
      }),
    ]
    downloadTextPdf(
      `messanta-close-${range.from.toISOString().slice(0, 10)}.pdf`,
      `Messanta ${CLOSE_TITLE[preset].toLowerCase()}`,
      lines
    )
  }

  return (
    <section className="rounded-[1.5rem] border border-white bg-white/90 p-4 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <h3 className="font-sora font-bold text-slate-900 text-lg">{CLOSE_TITLE[preset]}</h3>
          <p className="text-xs text-slate-500 font-sora">
            Paid sales, tips by waiter, and best selling items
          </p>
        </div>
        <button
          type="button"
          onClick={downloadPdf}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-sora font-semibold"
        >
          <Download className="h-4 w-4" />
          Download PDF
        </button>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        {PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPreset(item.id)}
            className={`px-3 py-1.5 rounded-full text-sm font-sora font-semibold border ${
              preset === item.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {item.label}
          </button>
        ))}
        <select
          value={waiter}
          onChange={(e) => setWaiter(e.target.value)}
          className="px-3 py-1.5 rounded-full border border-slate-200 text-sm font-sora"
        >
          <option value="all">All waiters</option>
          {waiters.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap gap-3 mb-4">
          <label className="text-sm font-sora text-slate-600">
            From
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="ml-2 px-3 py-1.5 rounded-xl border border-slate-200"
            />
          </label>
          <label className="text-sm font-sora text-slate-600">
            To
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="ml-2 px-3 py-1.5 rounded-xl border border-slate-200"
            />
          </label>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
            {[
              { label: 'Items sold', value: String(stats.itemsSold) },
              { label: 'Item sales', value: formatPrice(stats.sales) },
              { label: 'Tips', value: formatPrice(stats.tips) },
              { label: 'Collected', value: formatPrice(stats.collected) },
            ].map((card) => (
              <div key={card.label} className="rounded-2xl bg-slate-50 border border-slate-100 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wider text-slate-500 font-sora">{card.label}</p>
                <p className="text-xl font-sora font-bold text-slate-900 mt-1">{card.value}</p>
              </div>
            ))}
          </div>

          <p className="text-sm font-sora text-slate-700 mb-4">
            Best selling:{' '}
            <span className="font-semibold">
              {stats.best ? `${stats.best.name} · ${stats.best.qty} sold` : 'No sales in this period'}
            </span>
          </p>

          <div className="grid md:grid-cols-2 gap-4">
            <div>
              <h4 className="font-sora font-semibold text-sm mb-2">Tips to hand out</h4>
              {stats.tipsByWaiter.length === 0 ? (
                <p className="text-sm text-slate-400 font-sora">No tips</p>
              ) : (
                <ul className="space-y-1 text-sm font-sora">
                  {stats.tipsByWaiter.map((row) => (
                    <li key={row.name} className="flex justify-between">
                      <span>{row.name}</span>
                      <span className="font-semibold">{formatPrice(row.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="font-sora font-semibold text-sm mb-2">Items</h4>
              {stats.ranked.length === 0 ? (
                <p className="text-sm text-slate-400 font-sora">No items</p>
              ) : (
                <ul className="space-y-1 text-sm font-sora">
                  {stats.ranked.map((row) => (
                    <li key={row.name} className="flex justify-between gap-3">
                      <span className="truncate">{row.name}</span>
                      <span className="shrink-0">{row.qty} · {formatPrice(row.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
