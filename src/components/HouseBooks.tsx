import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { formatPrice } from '../lib/utils'
import { downloadTextPdf } from '../lib/simplePdf'
import {
  ReportOrder,
  ReportPreset,
  TrendPoint,
  booksWindow,
  changePercent,
  fetchSalesReport,
  grainFor,
  houseTotals,
  inRange,
  rangeForPreset,
  shiftRange,
  trendPoints,
} from '../lib/salesReport'

const PRESETS: { id: ReportPreset; label: string }[] = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'year', label: 'This year' },
  { id: 'custom', label: 'Custom' },
]

const HORIZONS: { id: ReportPreset; label: string; versus: string }[] = [
  { id: 'day', label: 'Today', versus: 'yesterday' },
  { id: 'week', label: 'This week', versus: 'last week' },
  { id: 'month', label: 'This month', versus: 'last month' },
  { id: 'year', label: 'This year', versus: 'last year' },
]

const PIE_PALETTE: [number, number, number][] = [
  [16, 78, 46],
  [168, 64, 32],
  [38, 88, 46],
  [348, 72, 48],
  [204, 72, 40],
  [92, 52, 36],
  [268, 52, 50],
  [28, 82, 42],
  [188, 70, 38],
  [328, 64, 46],
  [54, 80, 42],
  [142, 46, 34],
  [232, 58, 48],
  [4, 76, 50],
  [300, 48, 44],
  [112, 46, 36],
]

function pieColor(index: number): { h: number; s: number; l: number } {
  const preset = PIE_PALETTE[index]
  if (preset) return { h: preset[0], s: preset[1], l: preset[2] }
  return { h: Math.round((index * 137.508) % 360), s: 66, l: 44 }
}

function paint(color: { h: number; s: number; l: number }, lightness: number): string {
  return `hsl(${color.h} ${color.s}% ${Math.max(12, Math.min(78, lightness))}%)`
}

function countLabel(count: number, singular: string): string {
  return `${count} ${count === 1 ? singular : `${singular}s`}`
}

function shortMoney(value: number): string {
  if (Math.abs(value) >= 1000) {
    const scaled = value / 1000
    return `${scaled >= 10 ? Math.round(scaled) : scaled.toFixed(1)}k`
  }
  return String(Math.round(value))
}

function deltaLabel(current: number, previous: number): string {
  const change = changePercent(current, previous)
  if (change == null) return 'New'
  const rounded = Math.round(change)
  if (rounded === 0) return 'Same'
  return `${rounded > 0 ? '+' : ''}${rounded}%`
}

function Sparkline({ points }: { points: TrendPoint[] }) {
  const width = 120
  const height = 36
  const max = Math.max(...points.map((point) => point.sales), 1)
  const step = points.length > 1 ? width / (points.length - 1) : width
  const line = points
    .map((point, index) => {
      const x = index * step
      const y = height - (point.sales / max) * (height - 4) - 2
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-9" aria-hidden>
      <path d={line || `M 0 ${height} L ${width} ${height}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  const width = 640
  const height = 220
  const padL = 36
  const padR = 12
  const padT = 16
  const padB = 28
  const max = Math.max(...points.map((point) => point.sales + point.tips), 1)
  const innerW = width - padL - padR
  const innerH = height - padT - padB
  const step = points.length > 1 ? innerW / (points.length - 1) : innerW
  const xy = points.map((point, index) => {
    const x = padL + index * step
    const y = padT + innerH - ((point.sales + point.tips) / max) * innerH
    return { x, y, point }
  })
  const line = xy.map((spot, index) => `${index === 0 ? 'M' : 'L'} ${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`).join(' ')
  const area = xy.length
    ? `${line} L ${xy[xy.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${xy[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
    : ''
  const ticks = [0, 0.5, 1]
  const labelEvery = Math.max(1, Math.ceil(points.length / 8))

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-56" role="img" aria-label="Sales and tips over the selected period">
      {ticks.map((tick) => {
        const y = padT + innerH - tick * innerH
        return (
          <g key={tick}>
            <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#e7e5e4" strokeWidth="1" />
            <text x={0} y={y + 4} fill="#a8a29e" fontSize="11" fontFamily="Outfit, system-ui">
              {shortMoney(max * tick)}
            </text>
          </g>
        )
      })}
      <path d={area} fill="rgba(15,118,110,0.16)" />
      <path d={line} fill="none" stroke="#0f766e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {xy.map((spot) => (
        <circle key={`${spot.point.label}-${spot.x}`} cx={spot.x} cy={spot.y} r="3" fill="#1c1917" />
      ))}
      {xy.map((spot, index) =>
        index % labelEvery === 0 ? (
          <text key={`l-${spot.point.label}-${index}`} x={spot.x} y={height - 8} textAnchor="middle" fill="#78716c" fontSize="11" fontFamily="Outfit, system-ui">
            {spot.point.label}
          </text>
        ) : null
      )}
    </svg>
  )
}

type PieSlice = {
  name: string
  qty: number
  amount: number
  orders: number
  h: number
  s: number
  l: number
  color: string
}

function frontSpans(start: number, end: number): [number, number][] {
  const spans: [number, number][] = []
  let cursor = start
  while (cursor < end - 0.0001) {
    const turn = ((cursor % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    if (turn < Math.PI) {
      const next = Math.min(end, cursor + (Math.PI - turn))
      if (next - cursor > 0.02) spans.push([cursor, next])
      cursor = next
    } else {
      cursor = Math.min(end, cursor + (Math.PI * 2 - turn))
    }
  }
  return spans
}

function backSpans(start: number, end: number): [number, number][] {
  const spans: [number, number][] = []
  let cursor = start
  while (cursor < end - 0.0001) {
    const turn = ((cursor % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    if (turn >= Math.PI) {
      const next = Math.min(end, cursor + (Math.PI * 2 - turn))
      if (next - cursor > 0.02) spans.push([cursor, next])
      cursor = next
    } else {
      cursor = Math.min(end, cursor + (Math.PI - turn))
    }
  }
  return spans
}

function Pie3D({
  slices,
  active,
  onActive,
}: {
  slices: PieSlice[]
  active: number
  onActive: (index: number) => void
}) {
  const cx = 160
  const cy = 92
  const rx = 116
  const ry = 66
  const irx = 58
  const iry = 33
  const depth = 22
  const totalQty = slices.reduce((sum, slice) => sum + slice.qty, 0)
  let cursor = -Math.PI / 2
  const arcs = slices.map((slice, index) => {
    const sweep = totalQty === 0 ? 0 : (slice.qty / totalQty) * Math.PI * 2
    const start = cursor
    const end = cursor + Math.max(sweep, 0)
    cursor = end
    const popped = index === active
    const mid = (start + end) / 2
    const pull = popped ? 12 : 0
    return {
      ...slice,
      index,
      start,
      end,
      ox: Math.cos(mid) * pull,
      oy: Math.sin(mid) * pull * (ry / rx) - (popped ? 2 : 0),
    }
  })

  const at = (angle: number, ox: number, oy: number, inner = false) => {
    const radiusX = inner ? irx : rx
    const radiusY = inner ? iry : ry
    return {
      x: cx + ox + radiusX * Math.cos(angle),
      y: cy + oy + radiusY * Math.sin(angle),
    }
  }

  const topPath = (start: number, end: number, ox: number, oy: number) => {
    const large = end - start > Math.PI ? 1 : 0
    if (end - start >= Math.PI * 2 - 0.02) {
      const outerRight = at(0, ox, oy)
      const outerLeft = at(Math.PI, ox, oy)
      const innerRight = at(0, ox, oy, true)
      const innerLeft = at(Math.PI, ox, oy, true)
      return `M ${outerRight.x} ${outerRight.y} A ${rx} ${ry} 0 1 1 ${outerLeft.x} ${outerLeft.y} A ${rx} ${ry} 0 1 1 ${outerRight.x} ${outerRight.y} M ${innerRight.x} ${innerRight.y} A ${irx} ${iry} 0 1 0 ${innerLeft.x} ${innerLeft.y} A ${irx} ${iry} 0 1 0 ${innerRight.x} ${innerRight.y} Z`
    }
    const outerStart = at(start, ox, oy)
    const outerEnd = at(end - 0.008, ox, oy)
    const innerEnd = at(end - 0.008, ox, oy, true)
    const innerStart = at(start, ox, oy, true)
    return `M ${outerStart.x} ${outerStart.y} A ${rx} ${ry} 0 ${large} 1 ${outerEnd.x} ${outerEnd.y} L ${innerEnd.x} ${innerEnd.y} A ${irx} ${iry} 0 ${large} 0 ${innerStart.x} ${innerStart.y} Z`
  }

  const sidePath = (start: number, end: number, ox: number, oy: number, inner = false) => {
    const a = at(start, ox, oy, inner)
    const b = at(end, ox, oy, inner)
    const radiusX = inner ? irx : rx
    const radiusY = inner ? iry : ry
    const drop = inner ? depth * 0.72 : depth
    const large = end - start > Math.PI ? 1 : 0
    return `M ${a.x} ${a.y} A ${radiusX} ${radiusY} 0 ${large} 1 ${b.x} ${b.y} L ${b.x} ${b.y + drop} A ${radiusX} ${radiusY} 0 ${large} 0 ${a.x} ${a.y + drop} Z`
  }

  const walls = arcs
    .flatMap((arc) => [
      ...frontSpans(arc.start, arc.end).map(([start, end]) => ({
        key: `out-${arc.name}-${start.toFixed(3)}`,
        d: sidePath(start, end, arc.ox, arc.oy),
        fill: paint(arc, arc.l - 16),
        depth: Math.sin((start + end) / 2),
        index: arc.index,
        name: arc.name,
        qty: arc.qty,
        amount: arc.amount,
      })),
      ...backSpans(arc.start, arc.end).map(([start, end]) => ({
        key: `in-${arc.name}-${start.toFixed(3)}`,
        d: sidePath(start, end, arc.ox, arc.oy, true),
        fill: paint(arc, arc.l - 20),
        depth: Math.sin((start + end) / 2) - 2,
        index: arc.index,
        name: arc.name,
        qty: arc.qty,
        amount: arc.amount,
      })),
    ])
    .sort((a, b) => a.depth - b.depth)

  const focus = arcs[active] || arcs[0]

  return (
    <div>
      <svg viewBox="0 0 320 210" className="w-full max-w-[340px] mx-auto" role="img" aria-label="Share of items sold">
        <ellipse cx={cx} cy={cy + depth + 8} rx={rx * 0.92} ry={ry * 0.42} fill="rgba(28,25,23,0.12)" />
        {walls.map((wall) => (
          <path
            key={wall.key}
            d={wall.d}
            fill={wall.fill}
            onMouseEnter={() => onActive(wall.index)}
            onClick={() => onActive(wall.index)}
            className="cursor-pointer"
          >
            <title>
              {wall.name}: {wall.qty} sold, {formatPrice(wall.amount)}
            </title>
          </path>
        ))}
        {[...arcs].sort((a, b) => Number(a.index === active) - Number(b.index === active)).map((arc) =>
          arc.end - arc.start <= 0.001 ? null : (
            <path
              key={arc.name}
              d={topPath(arc.start, arc.end, arc.ox, arc.oy)}
              fill={paint(arc, arc.index === active ? arc.l + 6 : arc.l)}
              fillRule="evenodd"
              stroke="rgba(255,255,255,0.55)"
              strokeWidth="1"
              onMouseEnter={() => onActive(arc.index)}
              onClick={() => onActive(arc.index)}
              className="cursor-pointer"
            >
              <title>
                {arc.name}: {arc.qty} sold, {formatPrice(arc.amount)}
              </title>
            </path>
          )
        )}
        <ellipse cx={cx} cy={cy + 6} rx={irx - 8} ry={iry - 6} fill="#fffdfb" />
        {focus ? (
          <>
            <text x={cx} y={cy - 8} textAnchor="middle" fill="#a8a29e" fontSize="10" fontFamily="Outfit, system-ui">
              {active === 0 ? 'MOST SOLD' : 'SELECTED'}
            </text>
            <text x={cx} y={cy + 10} textAnchor="middle" fill="#1c1917" fontSize="13" fontWeight="700" fontFamily="Outfit, system-ui">
              {focus.name.length > 14 ? `${focus.name.slice(0, 13)}…` : focus.name}
            </text>
            <text x={cx} y={cy + 26} textAnchor="middle" fill="#57534e" fontSize="11" fontFamily="Outfit, system-ui">
              {focus.qty} sold · {formatPrice(focus.amount)}
            </text>
          </>
        ) : (
          <text x={cx} y={cy + 4} textAnchor="middle" fill="#a8a29e" fontSize="12" fontFamily="Outfit, system-ui">
            No sales yet
          </text>
        )}
      </svg>
    </div>
  )
}

export default function HouseBooks() {
  const [preset, setPreset] = useState<ReportPreset>('day')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [waiter, setWaiter] = useState('all')
  const [orders, setOrders] = useState<ReportOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [activeSlice, setActiveSlice] = useState(0)

  const range = useMemo(() => rangeForPreset(preset, fromDate, toDate), [preset, fromDate, toDate])

  useEffect(() => {
    let cancelled = false
    const load = (quiet: boolean) => {
      if (!quiet) setLoading(true)
      const window = booksWindow(preset, fromDate, toDate)
      fetchSalesReport(window.from, window.to)
        .then((rows) => {
          if (!cancelled) setOrders(rows)
        })
        .catch((err) => {
          if (!cancelled && !quiet) toast.error((err as Error).message || 'Could not load the books')
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }
    load(false)
    const channel = supabase
      .channel(`house-books-${Math.random().toString(36).slice(2, 9)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load(true))
      .subscribe()
    const poll = window.setInterval(() => load(true), 3000)
    return () => {
      cancelled = true
      window.clearInterval(poll)
      supabase.removeChannel(channel)
    }
  }, [preset, fromDate, toDate])

  const waiters = useMemo(() => {
    const names = new Set<string>()
    orders.forEach((order) => {
      if (order.waiter_name?.trim()) names.add(order.waiter_name.trim())
    })
    return Array.from(names).sort()
  }, [orders])

  const scoped = useMemo(() => {
    if (waiter === 'all') return orders
    return orders.filter((order) => (order.waiter_name || '').trim() === waiter)
  }, [orders, waiter])

  const currentOrders = useMemo(() => inRange(scoped, range.from, range.to), [scoped, range])
  const previousSpan = useMemo(() => shiftRange(range.from, range.to), [range])
  const previousOrders = useMemo(
    () => inRange(scoped, previousSpan.from, previousSpan.to),
    [scoped, previousSpan]
  )
  const current = useMemo(() => houseTotals(currentOrders), [currentOrders])
  const previous = useMemo(() => houseTotals(previousOrders), [previousOrders])
  const grain = grainFor(preset, range.from, range.to)
  const trend = useMemo(
    () => trendPoints(currentOrders, grain, range.from, range.to),
    [currentOrders, grain, range]
  )

  const horizons = useMemo(() => {
    return HORIZONS.map((horizon) => {
      const span = rangeForPreset(horizon.id, '', '')
      const before = shiftRange(span.from, span.to)
      const nowTotals = houseTotals(inRange(scoped, span.from, span.to))
      const thenTotals = houseTotals(inRange(scoped, before.from, before.to))
      const spark = trendPoints(
        inRange(scoped, span.from, span.to),
        grainFor(horizon.id, span.from, span.to),
        span.from,
        span.to
      )
      return { ...horizon, nowTotals, thenTotals, spark }
    })
  }, [scoped])

  const pieSlices = useMemo(
    () =>
      current.ranked.map((item, index) => {
        const color = pieColor(index)
        return { ...item, ...color, color: paint(color, color.l) }
      }),
    [current.ranked]
  )

  useEffect(() => {
    setActiveSlice(0)
  }, [preset, waiter, fromDate, toDate, current.ranked[0]?.name])

  const maxQty = current.ranked[0]?.qty || 1
  const maxAmount = Math.max(...current.ranked.map((item) => item.amount), 1)

  const downloadPdf = () => {
    const lines = [
      'Messanta — The Books',
      `Period: ${range.label}`,
      waiter === 'all' ? 'Waiter: whole house' : `Waiter: ${waiter}`,
      '',
      `Paid orders: ${current.orders}`,
      `Items sold: ${current.itemsSold}`,
      `Item sales: ${formatPrice(current.sales)}`,
      `Tips: ${formatPrice(current.tips)}`,
      `Collected: ${formatPrice(current.collected)}`,
      previous.collected
        ? `Previous stretch collected: ${formatPrice(previous.collected)} (${deltaLabel(current.collected, previous.collected)})`
        : 'Previous stretch: no paid orders',
      '',
      'Items',
      ...current.ranked.map(
        (item) =>
          `${item.name}: ${item.qty} sold across ${item.orders} orders, ${formatPrice(item.amount)}`
      ),
    ]
    downloadTextPdf(
      `messanta-books-${range.from.toISOString().slice(0, 10)}.pdf`,
      'Messanta — The Books',
      lines
    )
  }

  return (
    <section className="space-y-5">
      <div className="rounded-[1.75rem] border border-white bg-white/90 p-5 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-teal-700 font-sora">Messanta dashboard</p>
            <h3 className="font-display text-4xl sm:text-5xl text-slate-900 leading-none mt-1">The Books</h3>
            <p className="text-sm text-slate-500 font-sora mt-2 max-w-xl">
              What the house sold, how many times each item was ordered, and the money it brought in.
              Numbers update as payments land.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadPdf}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-sm font-sora font-semibold"
          >
            <Download className="h-4 w-4" />
            Download PDF
          </button>
        </div>

        <div className="flex flex-wrap gap-2 mt-5">
          {PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPreset(item.id)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-sora font-semibold border ${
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
            onChange={(event) => setWaiter(event.target.value)}
            className="px-3 py-1.5 rounded-full border border-slate-200 text-sm font-sora bg-white"
          >
            <option value="all">Whole house</option>
            {waiters.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap gap-3 mt-4">
            <label className="text-sm font-sora text-slate-600">
              From
              <input
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                className="ml-2 px-3 py-1.5 rounded-xl border border-slate-200"
              />
            </label>
            <label className="text-sm font-sora text-slate-600">
              To
              <input
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                className="ml-2 px-3 py-1.5 rounded-xl border border-slate-200"
              />
            </label>
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-20 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-teal-700" />
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {horizons.map((horizon) => (
              <button
                key={horizon.id}
                type="button"
                onClick={() => setPreset(horizon.id)}
                className={`text-left rounded-[1.4rem] border p-4 shadow-sm transition ${
                  preset === horizon.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white/90 border-white text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-[11px] uppercase tracking-[0.16em] font-sora ${preset === horizon.id ? 'text-teal-200' : 'text-slate-500'}`}>
                    {horizon.label}
                  </p>
                  <span className={`text-xs font-sora font-semibold ${preset === horizon.id ? 'text-amber-200' : 'text-teal-700'}`}>
                    {deltaLabel(horizon.nowTotals.collected, horizon.thenTotals.collected)}
                  </span>
                </div>
                <p className="font-sora font-bold text-2xl mt-2 tabular-nums">{formatPrice(horizon.nowTotals.collected)}</p>
                <p className={`text-xs font-sora mt-1 ${preset === horizon.id ? 'text-slate-300' : 'text-slate-500'}`}>
                  {countLabel(horizon.nowTotals.orders, 'order')} · {countLabel(horizon.nowTotals.itemsSold, 'item')} · vs {horizon.versus}
                </p>
                <div className={`mt-3 ${preset === horizon.id ? 'text-teal-200' : 'text-teal-700'}`}>
                  <Sparkline points={horizon.spark} />
                </div>
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-5 gap-3">
            <CompareCard
              title="Collected"
              hint={
                preset === 'day'
                  ? 'Against yesterday'
                  : preset === 'week'
                    ? 'Against last week'
                    : preset === 'month'
                      ? 'Against last month'
                      : preset === 'year'
                        ? 'Against last year'
                        : 'Against the previous stretch'
              }
              current={current.collected}
              previous={previous.collected}
              format={formatPrice}
            />
            <CompareCard
              title="Item sales"
              hint="Food and drink, before tips"
              current={current.sales}
              previous={previous.sales}
              format={formatPrice}
            />
            <CompareCard
              title="Tips"
              hint="Handed to the named waiter"
              current={current.tips}
              previous={previous.tips}
              format={formatPrice}
            />
            <CompareCard
              title="Items sold"
              hint="Units across paid orders"
              current={current.itemsSold}
              previous={previous.itemsSold}
              format={(value) => String(value)}
            />
            <CompareCard
              title="Paid orders"
              hint="Orders that reached the kitchen"
              current={current.orders}
              previous={previous.orders}
              format={(value) => String(value)}
            />
          </div>

          <div className="grid xl:grid-cols-5 gap-3">
            <div className="xl:col-span-2 rounded-[1.75rem] border border-white bg-white/95 p-5 sm:p-6 shadow-sm">
              <h4 className="font-display text-3xl text-slate-900">What sold</h4>
              <p className="text-xs text-slate-500 font-sora mt-1 mb-4">
                A donut slice for every item, each in its own color. The size is how many times it was ordered.
              </p>
              <Pie3D slices={pieSlices} active={Math.min(activeSlice, Math.max(pieSlices.length - 1, 0))} onActive={setActiveSlice} />
              <ul className="mt-4 space-y-2 max-h-80 overflow-y-auto">
                {pieSlices.length === 0 && (
                  <li className="text-sm text-slate-400 font-sora">No paid items in this stretch.</li>
                )}
                {pieSlices.map((slice, index) => (
                  <li key={slice.name}>
                    <button
                      type="button"
                      onClick={() => setActiveSlice(index)}
                      className={`w-full flex items-center gap-3 rounded-2xl px-3 py-2 text-left ${
                        index === activeSlice ? 'bg-stone-100' : 'hover:bg-stone-50'
                      }`}
                    >
                      <span className="h-3 w-3 rounded-full shrink-0" style={{ background: slice.color }} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-sora font-semibold text-sm text-slate-900 truncate">{slice.name}</span>
                        <span className="block text-xs text-slate-500 font-sora">
                          {slice.qty} sold · {countLabel(slice.orders, 'order')}
                        </span>
                      </span>
                      <span className="font-sora text-sm font-semibold text-slate-800 tabular-nums">{formatPrice(slice.amount)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div className="xl:col-span-3 rounded-[1.75rem] border border-white bg-white/95 p-5 sm:p-6 shadow-sm">
              <h4 className="font-display text-3xl text-slate-900">How the money moved</h4>
              <p className="text-xs text-slate-500 font-sora mt-1">
                Item sales plus tips across {range.label.toLowerCase()}. The line is the house total in each slice of time.
              </p>
              <div className="mt-4">
                <TrendChart points={trend} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                <MiniStat label="Peak slice" value={peakLabel(trend)} />
                <MiniStat label="Item sales" value={formatPrice(current.sales)} />
                <MiniStat label="Tips" value={formatPrice(current.tips)} />
              </div>
            </div>
          </div>

          <div className="rounded-[1.75rem] border border-white bg-white/95 p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
              <div>
                <h4 className="font-display text-3xl text-slate-900">Top of the house</h4>
                <p className="text-xs text-slate-500 font-sora mt-1">
                  Ranked by how many were sold. The dark bar is quantity. The teal bar is money.
                </p>
              </div>
              {current.ranked[0] && (
                <p className="text-sm font-sora text-slate-700">
                  Leading: <span className="font-semibold">{current.ranked[0].name}</span>
                  {' · '}
                  {current.ranked[0].qty} sold · {formatPrice(current.ranked[0].amount)}
                </p>
              )}
            </div>
            {current.ranked.length === 0 ? (
              <p className="text-sm text-slate-400 font-sora py-8 text-center">Paid orders will draw this chart.</p>
            ) : (
              <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {current.ranked.slice(0, 8).map((item, index) => (
                  <article key={item.name} className="rounded-2xl border border-stone-100 bg-stone-50/80 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-sora font-semibold text-slate-900 leading-tight">{item.name}</p>
                      <span className="text-[11px] font-sora text-stone-400">#{index + 1}</span>
                    </div>
                    <p className="mt-3 font-display text-3xl text-slate-900 leading-none">{item.qty}</p>
                    <p className="text-xs font-sora text-slate-500 mt-1">sold · {countLabel(item.orders, 'order')} · {formatPrice(item.amount)}</p>
                    <div className="mt-3 space-y-1.5">
                      <div className="h-1.5 rounded-full bg-white overflow-hidden">
                        <div className="h-full bg-slate-900 rounded-full" style={{ width: `${(item.qty / maxQty) * 100}%` }} />
                      </div>
                      <div className="h-1.5 rounded-full bg-white overflow-hidden">
                        <div className="h-full bg-teal-700 rounded-full" style={{ width: `${(item.amount / maxAmount) * 100}%` }} />
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div className="grid lg:grid-cols-3 gap-3">
            <div className="lg:col-span-2 rounded-[1.75rem] border border-white bg-white/95 p-5 sm:p-6 shadow-sm overflow-x-auto">
              <h4 className="font-display text-3xl text-slate-900 mb-4">Every item</h4>
              <table className="w-full text-sm font-sora">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="pb-2 font-semibold">Item</th>
                    <th className="pb-2 font-semibold">Sold</th>
                    <th className="pb-2 font-semibold">Orders</th>
                    <th className="pb-2 font-semibold text-right">Money</th>
                  </tr>
                </thead>
                <tbody>
                  {current.ranked.map((item) => (
                    <tr key={item.name} className="border-t border-stone-100">
                      <td className="py-2.5 pr-3 text-slate-900 font-medium">{item.name}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{item.qty}</td>
                      <td className="py-2.5 pr-3 tabular-nums">{item.orders}</td>
                      <td className="py-2.5 text-right tabular-nums font-semibold">{formatPrice(item.amount)}</td>
                    </tr>
                  ))}
                  {current.ranked.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-400">
                        Nothing sold in this stretch.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="rounded-[1.75rem] border border-white bg-white/95 p-5 sm:p-6 shadow-sm">
              <h4 className="font-display text-3xl text-slate-900">Tips to hand out</h4>
              <p className="text-xs text-slate-500 font-sora mt-1 mb-4">By the waiter named at checkout.</p>
              {current.tipsByWaiter.length === 0 ? (
                <p className="text-sm text-slate-400 font-sora">No tips in this stretch.</p>
              ) : (
                <ul className="space-y-3">
                  {current.tipsByWaiter.map((row) => {
                    const share = current.tips > 0 ? (row.amount / current.tips) * 100 : 0
                    return (
                      <li key={row.name}>
                        <div className="flex justify-between text-sm font-sora">
                          <span className="font-semibold text-slate-900">{row.name}</span>
                          <span>{formatPrice(row.amount)}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 rounded-full bg-stone-100 overflow-hidden">
                          <div className="h-full bg-amber-600 rounded-full" style={{ width: `${share}%` }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}

function peakLabel(points: TrendPoint[]): string {
  const peak = points.reduce<TrendPoint | null>((best, point) => {
    if (!best || point.sales + point.tips > best.sales + best.tips) return point
    return best
  }, null)
  if (!peak || peak.sales + peak.tips === 0) return '—'
  return peak.label
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-stone-50 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wider text-slate-400 font-sora">{label}</p>
      <p className="font-sora font-semibold text-slate-900 mt-0.5">{value}</p>
    </div>
  )
}

function CompareCard({
  title,
  hint,
  current,
  previous,
  format,
}: {
  title: string
  hint: string
  current: number
  previous: number
  format: (value: number) => string
}) {
  const max = Math.max(current, previous, 1)
  return (
    <article className="rounded-[1.4rem] border border-white bg-white/90 p-4 shadow-sm">
      <p className="text-[11px] uppercase tracking-[0.16em] text-slate-500 font-sora">{title}</p>
      <p className="font-sora font-bold text-xl text-slate-900 mt-1 tabular-nums">{format(current)}</p>
      <p className="text-[11px] text-slate-400 font-sora mt-0.5">{hint}</p>
      <div className="mt-3 space-y-1.5">
        <Bar label="Now" width={(current / max) * 100} tone="bg-slate-900" />
        <Bar label="Then" width={(previous / max) * 100} tone="bg-stone-300" />
      </div>
      <p className="text-xs font-sora text-teal-800 mt-2">
        {deltaLabel(current, previous)} · then {format(previous)}
      </p>
    </article>
  )
}

function Bar({ label, width, tone }: { label: string; width: number; tone: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-8 text-[10px] uppercase tracking-wide text-slate-400 font-sora">{label}</span>
      <div className="flex-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.max(width, currentWidth(width))}%` }} />
      </div>
    </div>
  )
}

function currentWidth(width: number): number {
  return width > 0 ? 4 : 0
}
