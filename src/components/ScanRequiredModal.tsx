import { motion, AnimatePresence } from 'framer-motion'
import { QrCode, X } from 'lucide-react'

interface ScanRequiredModalProps {
  open: boolean
  onClose: () => void
}

/**
 * Shown when a guest tries to pay without scanning a table or takeaway QR.
 */
const ScanRequiredModal = ({ open, onClose }: ScanRequiredModalProps) => {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/55 z-[100]"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            className="fixed inset-0 z-[110] flex items-center justify-center p-4"
          >
            <div
              className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="scan-required-title"
            >
              <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-amber-100 flex items-center justify-center">
                    <QrCode className="h-6 w-6 text-amber-700" />
                  </div>
                  <h2 id="scan-required-title" className="text-lg font-sora font-bold text-slate-900">
                    Scan a QR code
                  </h2>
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
                <p className="text-slate-700 font-sora leading-relaxed">
                  Scan a QR code from that table, or if it is a takeaway order, please scan the QR
                  code that is on the front desk.
                </p>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-3.5 rounded-xl bg-espresso-800 text-cream-50 font-sans font-medium hover:bg-espresso-900 transition-colors"
                >
                  Got it
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

export default ScanRequiredModal
