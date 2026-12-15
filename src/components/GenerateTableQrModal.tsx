import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { QRCodeCanvas } from 'qrcode.react'
import { Download, Plus, X, QrCode } from 'lucide-react'
import toast from 'react-hot-toast'
import { DEFAULT_TABLE_QR_COUNT, MAX_TABLE, MIN_TABLE, parseTable } from '../context/TableContext'
import { addTableQr, loadTableQrList } from '../lib/tableQrList'

function siteBase() {
  return (
    (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://messenta-coffee-menu.vercel.app')
  )
}

interface GenerateTableQrModalProps {
  open: boolean
  onClose: () => void
  /** Called with the updated table list after add */
  onTablesChange?: (tables: number[]) => void
}

const GenerateTableQrModal = ({ open, onClose, onTablesChange }: GenerateTableQrModalProps) => {
  const existing = loadTableQrList()
  const nextSuggest =
    existing.length > 0 ? Math.min(MAX_TABLE, Math.max(...existing) + 1) : DEFAULT_TABLE_QR_COUNT + 1
  const [raw, setRaw] = useState(String(nextSuggest))
  const previewRef = useRef<HTMLDivElement>(null)
  const printRef = useRef<HTMLDivElement>(null)

  const tableNumber = useMemo(() => parseTable(raw), [raw])
  const url = tableNumber != null ? `${siteBase()}/t/${tableNumber}` : null
  const alreadyListed = tableNumber != null && loadTableQrList().includes(tableNumber)

  const getCanvas = () =>
    printRef.current?.querySelector('canvas') || previewRef.current?.querySelector('canvas')

  const downloadPng = () => {
    if (tableNumber == null || !url) {
      toast.error(`Enter a table number between ${MIN_TABLE} and ${MAX_TABLE}`)
      return
    }
    const canvas = getCanvas()
    if (!canvas) {
      toast.error('QR not ready yet')
      return
    }
    const link = document.createElement('a')
    link.download = `messanta-table-${String(tableNumber).padStart(2, '0')}.png`
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  const addAndDownload = () => {
    if (tableNumber == null || !url) {
      toast.error(`Enter a table number between ${MIN_TABLE} and ${MAX_TABLE}`)
      return
    }
    const next = addTableQr(tableNumber)
    onTablesChange?.(next)
    downloadPng()
    toast.success(
      alreadyListed
        ? `Table ${tableNumber} QR downloaded`
        : `Table ${tableNumber} added — QR downloaded`
    )
    onClose()
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/45 z-[80]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            className="fixed inset-0 z-[90] flex items-center justify-center p-4"
          >
            <div
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                    <QrCode className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-sora font-bold text-slate-900">
                      Generate QR for new tables
                    </h2>
                    <p className="text-[11px] text-slate-500 font-sora">
                      Adds the table to this page · up to {MAX_TABLE}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 rounded-lg hover:bg-slate-100"
                  aria-label="Close"
                >
                  <X className="h-5 w-5 text-slate-500" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <label className="block">
                  <span className="text-xs font-sora font-semibold text-slate-600 uppercase tracking-wide">
                    Table number
                  </span>
                  <input
                    type="number"
                    min={MIN_TABLE}
                    max={MAX_TABLE}
                    value={raw}
                    onChange={(e) => setRaw(e.target.value)}
                    className="mt-1.5 w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-sora focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
                    placeholder={`e.g. ${nextSuggest}`}
                  />
                  {alreadyListed && (
                    <p className="mt-1.5 text-[11px] text-amber-700 font-sora">
                      Table {tableNumber} is already on the list. You can still re-download the PNG.
                    </p>
                  )}
                </label>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col items-center gap-3">
                  {url && tableNumber != null ? (
                    <>
                      <p className="text-sm font-display font-bold text-slate-900">
                        Table {tableNumber}
                      </p>
                      <div ref={previewRef} className="rounded-xl bg-white p-3 border border-slate-100">
                        <QRCodeCanvas value={url} size={200} level="H" includeMargin />
                      </div>
                      <div ref={printRef} className="sr-only" aria-hidden>
                        <QRCodeCanvas value={url} size={1024} level="H" includeMargin />
                      </div>
                      <p className="text-[10px] text-slate-400 font-sora break-all text-center">{url}</p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500 font-sora py-8 text-center">
                      Enter a valid table number ({MIN_TABLE}–{MAX_TABLE})
                    </p>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={addAndDownload}
                    disabled={tableNumber == null}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-sora font-semibold bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Plus className="h-4 w-4" />
                    {alreadyListed ? 'Re-download PNG' : 'Add & download'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadPng()
                      if (tableNumber != null) toast.success(`Downloaded Table ${tableNumber} QR`)
                    }}
                    disabled={tableNumber == null}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-sora font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Download className="h-4 w-4" />
                    Download only
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

export default GenerateTableQrModal
