import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Download, Printer, ArrowLeft, Plus, Trash2 } from 'lucide-react'
import toast from 'react-hot-toast'
import GenerateTableQrModal from '../components/GenerateTableQrModal'
import { loadTableQrList, removeTableQr } from '../lib/tableQrList'

const SITE =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/$/, '') ||
  (typeof window !== 'undefined' ? window.location.origin : 'https://messanta-coffee-menu.vercel.app')

function tableUrl(n: number) {
  return `${SITE}/t/${n}`
}

const TAKEAWAY_URL = `${SITE}/t/takeaway`

const TableQrPrintPage = () => {
  const [generateOpen, setGenerateOpen] = useState(false)
  const [tables, setTables] = useState<number[]>(() => loadTableQrList())

  const syncTables = useCallback((next: number[]) => {
    setTables(next)
  }, [])

  const handleRemove = (n: number) => {
    if (!window.confirm(`Remove Table ${n} QR from this list?`)) return
    const next = removeTableQr(n)
    setTables(next)
    toast.success(`Table ${n} QR removed`)
  }

  const subtitle = useMemo(() => {
    if (tables.length === 0) return `No tables · front desk · ${SITE}`
    const lo = tables[0]
    const hi = tables[tables.length - 1]
    return `${tables.length} tables (${lo}–${hi}) + front desk · ${SITE}`
  }, [tables])

  return (
    <div className="min-h-screen bg-[#f3f6f7] text-slate-900">
      <div className="print:hidden sticky top-0 z-20 border-b border-white/60 bg-white/80 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              to="/orders"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-sora text-slate-600 hover:bg-slate-50 border border-slate-200"
            >
              <ArrowLeft className="h-4 w-4" />
              Order desk
            </Link>
            <div>
              <h1 className="font-display font-bold text-lg">Table & takeaway QR codes</h1>
              <p className="text-xs text-slate-500 font-sora">{subtitle}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-sora font-semibold bg-white border border-teal-200 text-teal-700 hover:bg-teal-50"
            >
              <Plus className="h-4 w-4" />
              Generate QR
            </button>
            <a
              href="/print-qr/tables/takeaway.png"
              download
              className="inline-flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-sora bg-white border border-slate-200 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Takeaway PNG
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-sora font-semibold bg-teal-600 text-white shadow-md shadow-teal-600/20 hover:bg-teal-700"
            >
              <Printer className="h-4 w-4" />
              Print all
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8 print:py-4 print:max-w-none">
        <p className="print:hidden mb-6 text-sm text-slate-500 font-sora max-w-2xl">
          Stick one QR on each table. Place the orange <strong>Takeaway</strong> QR at the cashier /
          front desk. Use <strong>Generate QR</strong> for new tables, or <strong>Remove</strong> if
          you added one by mistake.
        </p>

        <article className="mb-6 rounded-2xl border-2 border-orange-300 bg-orange-50/80 p-5 shadow-sm flex flex-col sm:flex-row items-center gap-5 break-inside-avoid print:border-orange-400">
          <div className="rounded-xl bg-white p-3 border border-orange-200">
            <QRCodeSVG value={TAKEAWAY_URL} size={160} level="H" includeMargin />
          </div>
          <div className="text-center sm:text-left">
            <p className="text-[10px] font-sora uppercase tracking-[0.2em] text-orange-700 mb-1">
              Front desk · cashier
            </p>
            <h2 className="text-2xl font-display font-bold text-slate-900 mb-2">Takeaway</h2>
            <p className="text-sm text-slate-600 font-sora mb-2 max-w-md">
              Scan this before ordering for pickup. Orders show as Takeaway on the order desk.
            </p>
            <p className="text-[10px] text-slate-400 font-sora break-all">{TAKEAWAY_URL}</p>
            <a
              href="/print-qr/tables/takeaway.png"
              download="messanta-takeaway.png"
              className="print:hidden inline-block mt-3 text-xs font-sora font-semibold text-orange-700 hover:underline"
            >
              Download PNG
            </a>
          </div>
        </article>

        {tables.length === 0 ? (
          <div className="print:hidden rounded-2xl border border-dashed border-slate-300 bg-white/70 py-16 text-center">
            <p className="text-slate-500 font-sora text-sm mb-4">No table QRs in the list.</p>
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-sora font-semibold bg-teal-600 text-white hover:bg-teal-700"
            >
              <Plus className="h-4 w-4" />
              Generate QR
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 print:grid-cols-3 print:gap-6">
            {tables.map((n) => {
              const url = tableUrl(n)
              const png = `/print-qr/tables/table-${String(n).padStart(2, '0')}.png`
              return (
                <article
                  key={n}
                  className="relative rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col items-center text-center break-inside-avoid print:shadow-none print:border-slate-300"
                >
                  <button
                    type="button"
                    onClick={() => handleRemove(n)}
                    className="print:hidden absolute top-2 right-2 p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                    title={`Remove Table ${n}`}
                    aria-label={`Remove Table ${n} QR`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                  <p className="text-[10px] font-sora uppercase tracking-[0.2em] text-teal-700 mb-1">
                    Messanta
                  </p>
                  <h2 className="text-xl font-display font-bold text-slate-900 mb-3">Table {n}</h2>
                  <div className="rounded-xl bg-white p-2 border border-slate-100">
                    <QRCodeSVG value={url} size={140} level="H" includeMargin />
                  </div>
                  <p className="mt-3 text-[10px] text-slate-400 font-sora break-all leading-snug">
                    {url}
                  </p>
                  <a
                    href={png}
                    download={`messanta-table-${n}.png`}
                    className="print:hidden mt-3 text-xs font-sora font-semibold text-teal-700 hover:underline"
                  >
                    Download PNG
                  </a>
                </article>
              )
            })}
          </div>
        )}
      </div>

      <GenerateTableQrModal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onTablesChange={syncTables}
      />
    </div>
  )
}

export default TableQrPrintPage
