import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Download, Printer, ArrowLeft } from 'lucide-react'
import { MAX_TABLE } from '../context/TableContext'

const SITE =
  (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/$/, '') ||
  (typeof window !== 'undefined' ? window.location.origin : 'https://messenta-coffee-menu.vercel.app')

function tableUrl(n: number) {
  return `${SITE}/t/${n}`
}

const TAKEAWAY_URL = `${SITE}/t/takeaway`

const TableQrPrintPage = () => {
  const tables = useMemo(() => Array.from({ length: MAX_TABLE }, (_, i) => i + 1), [])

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
              <p className="text-xs text-slate-500 font-sora">15 tables + front desk · {SITE}</p>
            </div>
          </div>
          <div className="flex gap-2">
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
          front desk. Guests who open the menu without scanning cannot pay.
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

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 print:grid-cols-3 print:gap-6">
          {tables.map((n) => {
            const url = tableUrl(n)
            const png = `/print-qr/tables/table-${String(n).padStart(2, '0')}.png`
            return (
              <article
                key={n}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col items-center text-center break-inside-avoid print:shadow-none print:border-slate-300"
              >
                <p className="text-[10px] font-sora uppercase tracking-[0.2em] text-teal-700 mb-1">
                  Messanta
                </p>
                <h2 className="text-xl font-display font-bold text-slate-900 mb-3">Table {n}</h2>
                <div className="rounded-xl bg-white p-2 border border-slate-100">
                  <QRCodeSVG value={url} size={140} level="H" includeMargin />
                </div>
                <p className="mt-3 text-[10px] text-slate-400 font-sora break-all leading-snug">{url}</p>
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
      </div>
    </div>
  )
}

export default TableQrPrintPage
