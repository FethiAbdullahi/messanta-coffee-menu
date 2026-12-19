import { useEffect, useState } from 'react'
import { useParams, Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CheckCircle, Loader2, Clock, ArrowLeft, XCircle, Armchair } from 'lucide-react'
import Header from '../components/Header'
import Footer from '../components/Footer'
import { useOrder } from '../hooks/useOrders'
import { formatPrice } from '../lib/utils'
import { isOrderPaid, verifyChapaReturn } from '../lib/orders'

const OrderSuccessPage = () => {
  const { orderId } = useParams<{ orderId: string }>()
  const [searchParams] = useSearchParams()
  const { order, loading, refetch } = useOrder(orderId)
  const [verifying, setVerifying] = useState(false)
  const [verifyTried, setVerifyTried] = useState(false)

  const chapaTxFromUrl =
    searchParams.get('trx_ref') ||
    searchParams.get('tx_ref') ||
    searchParams.get('merchant_reference') ||
    undefined

  // After Chapa return: ask server to verify. Never mark paid in the browser.
  useEffect(() => {
    if (!orderId || !order || verifyTried) return
    if (isOrderPaid(order) || order.status === 'payment_failed') {
      setVerifyTried(true)
      return
    }
    if (order.status !== 'pending_payment') {
      setVerifyTried(true)
      return
    }

    let cancelled = false
    ;(async () => {
      setVerifying(true)
      try {
        // Prefer Chapa query tx_ref when present; else look up by order id
        await verifyChapaReturn(orderId, chapaTxFromUrl || order.tx_ref || undefined)
        if (!cancelled) await refetch()
      } catch {
        /* stay on awaiting */
      } finally {
        if (!cancelled) {
          setVerifying(false)
          setVerifyTried(true)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [orderId, order, verifyTried, refetch, chapaTxFromUrl])

  if (loading || (verifying && !verifyTried)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-10 w-10 animate-spin text-amber-500 mx-auto" />
          <p className="mt-3 text-sm text-slate-500 font-sora">Confirming payment with Chapa…</p>
        </div>
      </div>
    )
  }

  if (!order) {
    return (
      <div className="min-h-screen">
        <Header solid />
        <div className="pt-32 text-center">
          <h1 className="text-2xl font-bold text-gray-900">Order not found</h1>
          <Link to="/" className="text-amber-600 mt-4 inline-block">
            Back to menu
          </Link>
        </div>
      </div>
    )
  }

  const isPaid = isOrderPaid(order)
  const isPending = order.status === 'pending_payment'
  const isFailed = order.status === 'payment_failed'

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50 to-orange-50">
      <Header solid />
      <div className="pt-28 pb-16 px-4">
        <div className="container mx-auto max-w-lg">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl shadow-xl overflow-hidden text-center"
          >
            <div
              className={`p-8 ${
                isPaid ? 'bg-green-50' : isFailed ? 'bg-red-50' : 'bg-amber-50'
              }`}
            >
              {isPaid ? (
                <CheckCircle className="h-16 w-16 text-green-500 mx-auto mb-4" />
              ) : isFailed ? (
                <XCircle className="h-16 w-16 text-red-500 mx-auto mb-4" />
              ) : (
                <Clock className="h-16 w-16 text-amber-500 mx-auto mb-4 animate-pulse" />
              )}
              <h1 className="text-2xl font-sora font-bold text-gray-900 mb-2">
                {isPaid
                  ? 'Payment complete'
                  : isFailed
                    ? 'Payment declined'
                    : 'Waiting for Chapa confirmation'}
              </h1>
              <p className="text-gray-600">
                {isPaid
                  ? 'Payment was verified. Your order was sent to the kitchen.'
                  : isFailed
                    ? 'Nothing was sent to the kitchen. You can try again.'
                    : 'We have not received a successful payment from Chapa yet. If you already paid, wait a moment or tap refresh below.'}
              </p>
              <p className="text-sm text-gray-500 mt-2">Order #{order.order_number}</p>
              {order.order_type === 'takeaway' ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-orange-600 text-white px-3 py-1 text-sm font-semibold">
                  Takeaway
                </p>
              ) : order.table_number != null ? (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-teal-600 text-white px-3 py-1 text-sm font-semibold">
                  <Armchair className="h-4 w-4" />
                  Table {order.table_number}
                </p>
              ) : null}
            </div>

            <div className="p-6 text-left space-y-3">
              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between text-sm">
                  <span className="text-gray-700">
                    {item.quantity}× {item.product_name}
                  </span>
                  <span className="font-medium">{formatPrice(item.line_total)}</span>
                </div>
              ))}
              <div className="border-t border-gray-100 pt-3 flex justify-between text-sm">
                <span>Items</span>
                <span>{formatPrice(order.subtotal)}</span>
              </div>
              {(order.tip_amount || 0) > 0 && (
                <div className="flex justify-between text-sm font-sora text-amber-800">
                  <span>Tip{order.waiter_name ? ` · ${order.waiter_name}` : ''}</span>
                  <span>{formatPrice(order.tip_amount || 0)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold">
                <span>Total</span>
                <span className="text-amber-600">{formatPrice(order.total)}</span>
              </div>

              {isPaid && (
                <div className="mt-4 p-4 bg-green-50 rounded-xl text-sm space-y-1">
                  <p className="text-green-800 font-medium">
                    Status: {order.status.replace('_', ' ').toUpperCase()}
                  </p>
                  {order.paid_at && (
                    <p className="text-green-700/80 text-xs">
                      Paid at {new Date(order.paid_at).toLocaleString()}
                    </p>
                  )}
                  {order.payment_reference && (
                    <p className="text-green-700/80 text-xs font-mono">
                      Ref: {order.payment_reference}
                    </p>
                  )}
                </div>
              )}

              {isPending && (
                <button
                  type="button"
                  onClick={async () => {
                    setVerifying(true)
                    try {
                      await verifyChapaReturn(
                        order.id,
                        chapaTxFromUrl || order.tx_ref || undefined
                      )
                      await refetch()
                    } finally {
                      setVerifying(false)
                      setVerifyTried(true)
                    }
                  }}
                  className="block w-full py-3 mt-4 border border-amber-300 text-amber-800 font-semibold rounded-xl text-center hover:bg-amber-50 transition-colors"
                >
                  Check payment status
                </button>
              )}

              {(isPending || isFailed) && (
                <Link
                  to={`/order/checkout/${order.id}`}
                  className="block w-full py-3 mt-2 bg-amber-500 text-white font-semibold rounded-xl text-center hover:bg-amber-600 transition-colors"
                >
                  {isFailed ? 'Try payment again' : 'Back to Pay'}
                </Link>
              )}

              <Link
                to="/"
                className="flex items-center justify-center gap-2 text-amber-700 hover:text-amber-800 font-medium mt-4"
              >
                <ArrowLeft className="h-4 w-4" />
                Back to menu
              </Link>
            </div>
          </motion.div>
        </div>
      </div>
      <Footer />
    </div>
  )
}

export default OrderSuccessPage
