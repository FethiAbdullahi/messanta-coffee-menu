import { AnimatePresence, motion } from 'framer-motion'
import { X, Plus, Minus, Trash2 } from 'lucide-react'
import { useCart } from '../context/CartContext'
import { formatPrice } from '../lib/utils'
import { canUsePayments, paymentsDisabledReason } from '../lib/payments'
import { useTable } from '../context/TableContext'

interface CartDrawerProps {
  open: boolean
  onClose: () => void
  onCheckout: () => void
}

const CartDrawer = ({ open, onClose, onCheckout }: CartDrawerProps) => {
  const { items, subtotal, updateQuantity, removeItem } = useCart()
  const { isTakeaway } = useTable()
  const payAllowed = canUsePayments(isTakeaway)
  const payBlockedTitle = paymentsDisabledReason(isTakeaway)

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-espresso-900/40 z-[60]"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="fixed right-0 top-0 bottom-0 w-full max-w-md bg-cream-50 z-[70] border-l border-cream-200 flex flex-col"
          >
            <div className="flex items-center justify-between p-5 border-b border-cream-200">
              <h2 className="text-xl font-display font-medium text-espresso-900">Your Order</h2>
              <button
                onClick={onClose}
                className="p-2 rounded-lg hover:bg-cream-200 transition-colors"
                aria-label="Close cart"
              >
                <X className="h-5 w-5 text-espresso-500" strokeWidth={1.5} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {items.length === 0 ? (
                <div className="text-center py-16">
                  <p className="text-espresso-500 font-sans font-light">Your cart is empty</p>
                  <p className="text-sm text-espresso-400 mt-1 font-sans font-light">
                    Add items from the menu
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center gap-4 p-4 bg-white rounded-xl border border-cream-200"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-medium text-espresso-900 truncate">
                          {item.name}
                        </p>
                        <p className="text-sm text-espresso-600 font-sans">
                          {formatPrice(item.price)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                          className="p-1.5 rounded-lg bg-cream-50 border border-cream-200 hover:bg-cream-100"
                        >
                          <Minus className="h-4 w-4 text-espresso-700" strokeWidth={1.5} />
                        </button>
                        <span className="w-8 text-center font-sans font-medium text-espresso-900">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                          className="p-1.5 rounded-lg bg-cream-50 border border-cream-200 hover:bg-cream-100"
                        >
                          <Plus className="h-4 w-4 text-espresso-700" strokeWidth={1.5} />
                        </button>
                        <button
                          onClick={() => removeItem(item.productId)}
                          className="p-1.5 rounded-lg text-espresso-400 hover:text-espresso-800 hover:bg-cream-100 ml-1"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {items.length > 0 && (
              <div className="p-5 border-t border-cream-200 bg-white">
                <div className="flex justify-between items-center mb-4">
                  <span className="text-espresso-600 font-sans font-light">Subtotal</span>
                  <span className="text-2xl font-display font-medium text-espresso-900">
                    {formatPrice(subtotal)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCheckout}
                  disabled={!payAllowed}
                  title={payBlockedTitle}
                  className="w-full py-4 bg-espresso-800 text-cream-50 font-sans font-medium rounded-xl hover:bg-espresso-900 transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-espresso-800"
                >
                  Pay
                </button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

export default CartDrawer
