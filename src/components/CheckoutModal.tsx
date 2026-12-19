import { useState } from 'react'
import TipPicker from './TipPicker'
import { resolveTip, tipNeedsWaiterName } from '../lib/tips'
import { useNavigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, CreditCard, Loader2, Armchair, ShoppingBag } from 'lucide-react'
import toast from 'react-hot-toast'
import { CartItem } from '../types/orders'
import { createOrder } from '../lib/orders'
import { canUsePayments, paymentsDisabledReason } from '../lib/payments'
import { formatPrice } from '../lib/utils'
import { useTable } from '../context/TableContext'
import ScanRequiredModal from './ScanRequiredModal'

interface CheckoutModalProps {
  open: boolean
  onClose: () => void
  items: CartItem[]
  onSuccess?: () => void
}

const CheckoutModal = ({ open, onClose, items, onSuccess }: CheckoutModalProps) => {
  const [loading, setLoading] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [waiterName, setWaiterName] = useState('')
  const [tipAmount, setTipAmount] = useState(0)
  const [customTip, setCustomTip] = useState('')
  const navigate = useNavigate()
  const { tableNumber, hasServiceContext, isTakeaway } = useTable()

  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0)
  const payAllowed = canUsePayments(isTakeaway)
  const payBlockedTitle = paymentsDisabledReason(isTakeaway)

  const handlePay = async () => {
    if (!payAllowed || items.length === 0) return
    if (!hasServiceContext) {
      setScanOpen(true)
      return
    }
    setLoading(true)
    try {
      const tip = resolveTip(waiterName, tipAmount)
      const order = await createOrder(items, {
        tableNumber: isTakeaway ? null : tableNumber,
        orderType: isTakeaway ? 'takeaway' : 'dine_in',
        waiterName: tip.waiterName,
        tipAmount: tip.tipAmount,
      })
      onSuccess?.()
      onClose()
      navigate(`/order/checkout/${order.id}`)
    } catch (err) {
      const msg = (err as Error).message
      if (msg === 'NO_SERVICE_CONTEXT') setScanOpen(true)
      else toast.error(msg || 'Could not place order')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-[80]"
              onClick={onClose}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="fixed inset-0 z-[90] flex items-center justify-center p-4"
              onClick={onClose}
            >
              <div
                className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between p-5 border-b border-gray-100">
                  <h2 className="text-xl font-sora font-bold text-gray-900">Confirm Order</h2>
                  <button
                    onClick={onClose}
                    className="p-2 rounded-lg hover:bg-gray-100"
                    aria-label="Close"
                  >
                    <X className="h-5 w-5 text-gray-500" />
                  </button>
                </div>

                <div className="p-5 space-y-3 max-h-64 overflow-y-auto">
                  {items.map((item) => (
                    <div key={item.productId} className="flex justify-between text-sm">
                      <span className="text-gray-700">
                        {item.quantity}× {item.name}
                      </span>
                      <span className="font-medium text-gray-900">
                        {formatPrice(item.price * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="px-5 py-4 bg-gray-50 border-t border-gray-100 space-y-4">
                  <TipPicker
                    waiterName={waiterName}
                    onWaiterName={setWaiterName}
                    tipAmount={tipAmount}
                    onTipAmount={setTipAmount}
                    customTip={customTip}
                    onCustomTip={setCustomTip}
                  />
                  {isTakeaway ? (
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-orange-50 border border-orange-200 px-3 py-1.5 text-sm font-sora font-semibold text-orange-800">
                      <ShoppingBag className="h-4 w-4" />
                      Takeaway
                    </div>
                  ) : tableNumber != null ? (
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-teal-50 border border-teal-200 px-3 py-1.5 text-sm font-sora font-semibold text-teal-800">
                      <Armchair className="h-4 w-4" />
                      Table {tableNumber}
                    </div>
                  ) : null}
                  {tipAmount > 0 && (
                    <p className="text-xs font-sora text-amber-800 mb-2">
                      Items {formatPrice(total)} + tip {formatPrice(tipAmount)}
                      {waiterName.trim() ? ` for ${waiterName.trim()}` : ''}
                    </p>
                  )}
                  <div className="flex justify-between items-center mb-4">
                    <span className="text-gray-600">Pay</span>
                    <span className="text-2xl font-sora font-bold text-gray-900">
                      {formatPrice(total + (tipAmount > 0 ? tipAmount : 0))}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500 mb-4">
                    {isTakeaway
                      ? 'Takeaway order — pay next, then pick up at the front desk.'
                      : tableNumber != null
                        ? `This order will be sent to the front desk for Table ${tableNumber}. Payment with Chapa comes next.`
                        : 'Scan a table QR or the front-desk takeaway QR before paying.'}
                  </p>
                  <button
                    type="button"
                    onClick={handlePay}
                    disabled={loading || !payAllowed || tipNeedsWaiterName(waiterName, tipAmount)}
                    title={payBlockedTitle}
                    className="w-full py-4 bg-espresso-800 text-cream-50 font-sans font-medium rounded-xl hover:bg-espresso-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-espresso-800 flex items-center justify-center gap-2"
                  >
                    {loading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <>
                        <CreditCard className="h-5 w-5" />
                        Pay
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
      <ScanRequiredModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </>
  )
}

export default CheckoutModal
