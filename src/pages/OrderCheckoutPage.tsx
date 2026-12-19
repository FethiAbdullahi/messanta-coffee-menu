import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CreditCard, Loader2, ArrowLeft } from 'lucide-react'
import toast from 'react-hot-toast'
import Header from '../components/Header'
import Footer from '../components/Footer'
import CheckoutOrderHero, { resolveCheckoutTheme } from '../components/CheckoutOrderHero'
import ScanRequiredModal from '../components/ScanRequiredModal'
import { useOrder } from '../hooks/useOrders'
import { startChapaCheckout, isOrderPaid } from '../lib/orders'
import { canUsePayments, paymentsDisabledReason } from '../lib/payments'
import { formatPrice } from '../lib/utils'
import { useTable } from '../context/TableContext'

function toLocalPhoneDisplay(stored: string): string {
  const digits = stored.replace(/\D/g, '')
  if (digits.startsWith('251') && digits.length >= 12) return `0${digits.slice(3, 12)}`
  return stored
}

const PAGE_BG: Record<string, string> = {
  hot: 'from-rose-50 via-orange-50 to-amber-50',
  cold: 'from-sky-50 via-cyan-50 to-teal-50',
  mojito: 'from-lime-50 via-emerald-50 to-teal-50',
  cake: 'from-fuchsia-50 via-pink-50 to-rose-50',
  food: 'from-orange-50 via-amber-50 to-yellow-50',
  mix: 'from-violet-50 via-fuchsia-50 to-amber-50',
}

const OrderCheckoutPage = () => {
  const { orderId } = useParams<{ orderId: string }>()
  const { order, loading } = useOrder(orderId)
  const navigate = useNavigate()
  const { tableNumber, hasServiceContext, isTakeaway } = useTable()
  const [paying, setPaying] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [retryCheckout, setRetryCheckout] = useState(false)
  const [guestName, setGuestName] = useState('')
  const [phone, setPhone] = useState('')

  useEffect(() => {
    if (!order) return
    if (order.customer_name) setGuestName(order.customer_name.trim())
    if (order.customer_phone) setPhone(toLocalPhoneDisplay(order.customer_phone.trim()))
  }, [order?.id])

  const handlePay = async () => {
    if (!order) return
    const orderIsTakeaway = order.order_type === 'takeaway' || isTakeaway
    if (!canUsePayments(orderIsTakeaway)) return

    if (!hasServiceContext && order.table_number == null && order.order_type !== 'takeaway') {
      setScanOpen(true)
      return
    }

    if (!phone.trim()) {
      toast.error('Phone number is required')
      return
    }

    const nameParts = guestName.trim().split(/\s+/).filter(Boolean)
    const firstName = nameParts[0] || 'Guest'
    const lastName = nameParts.slice(1).join(' ') || 'Customer'

    setPaying(true)

    try {
      const { checkout_url } = await startChapaCheckout({
        orderId: order.id,
        phone: phone.trim(),
        firstName,
        lastName,
        mode: 'hosted',
      })
      if (!checkout_url) {
        throw new Error('Chapa did not return a checkout URL')
      }
      window.location.href = checkout_url
    } catch (err) {
      const message = (err as Error).message || 'Payment could not start'
      toast.error(
        /CHAPA_NOT_CONFIGURED|not configured|Secret|CHAPA_SECRET|PUBLIC_SITE_URL/i.test(message)
          ? 'Chapa is not fully configured on Supabase yet (secret key / PUBLIC_SITE_URL).'
          : message
      )
    } finally {
      setPaying(false)
    }
  }

  const previewTheme = useMemo(
    () => (order ? resolveCheckoutTheme(order.items, {}) : null),
    [order]
  )
  const pageBg = PAGE_BG[previewTheme?.id || 'hot']

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-amber-500" />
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

  if (isOrderPaid(order)) {
    navigate(`/order/success/${order.id}`, { replace: true })
    return null
  }

  const canRetryPay =
    order.status === 'pending_payment' || order.status === 'payment_failed'

  if (!canRetryPay) {
    navigate(`/order/success/${order.id}`, { replace: true })
    return null
  }

  if (order.status === 'payment_failed' && !retryCheckout) {
    return (
      <div className={`min-h-screen bg-gradient-to-br ${pageBg}`}>
        <Header solid />
        <div className="pt-32 px-4 text-center max-w-md mx-auto">
          <h1 className="text-2xl font-bold text-gray-900">Payment was not completed</h1>
          <p className="mt-3 text-gray-600 text-sm">
            Order #{order.order_number} was not sent to the kitchen. Enter your details again to pay
            with Chapa.
          </p>
          <button
            type="button"
            onClick={() => setRetryCheckout(true)}
            className="mt-6 px-5 py-3 rounded-xl bg-amber-500 text-black font-semibold"
          >
            Try again
          </button>
          <Link to="/" className="mt-4 block text-sm text-amber-700 hover:underline">
            Back to menu
          </Link>
        </div>
      </div>
    )
  }

  const displayTable = order.table_number ?? tableNumber
  const takeaway = order.order_type === 'takeaway' || isTakeaway
  const payAllowed = canUsePayments(takeaway)
  const payBlockedTitle = paymentsDisabledReason(takeaway)

  return (
    <div className={`min-h-screen bg-gradient-to-br ${pageBg}`}>
      <Header solid />
      <div className="pt-28 pb-16 px-4">
        <div className="container mx-auto max-w-lg">
          <Link
            to="/"
            className="inline-flex items-center text-slate-600 hover:text-slate-900 font-medium mb-8"
          >
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to menu
          </Link>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-3xl shadow-xl overflow-hidden ring-1 ring-black/5"
          >
            <CheckoutOrderHero
              orderNumber={order.order_number}
              items={order.items}
              takeaway={takeaway}
              tableNumber={displayTable}
              retry={order.status === 'payment_failed'}
            />

            <div className="p-6 space-y-4">
              {order.status === 'payment_failed' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 font-sora">
                  Previous payment did not go through. Confirm your name and phone, then pay again.
                </div>
              )}

              {order.items.map((item) => (
                <div key={item.id} className="flex justify-between">
                  <span className="text-gray-700">
                    {item.quantity}× {item.product_name}
                  </span>
                  <span className="font-medium">{formatPrice(item.line_total)}</span>
                </div>
              ))}

              {(order.tip_amount || 0) > 0 && (
                <div className="flex justify-between text-sm font-sora text-amber-800">
                  <span>Tip · {order.waiter_name}</span>
                  <span>{formatPrice(order.tip_amount || 0)}</span>
                </div>
              )}

              <div className="border-t border-gray-100 pt-4 flex justify-between items-center">
                <span className="text-lg font-sora font-semibold text-gray-900">Total</span>
                <span className="text-2xl font-sora font-bold text-slate-900">
                  {formatPrice(order.total)}
                </span>
              </div>

              <div className="space-y-3 pt-2">
                <p className="text-xs text-slate-500 font-sora">
                  Enter your name and phone. We save the phone on your order and send it to Chapa.
                </p>
                <input
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  placeholder="Your name (e.g. Ababa Kebede)"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  autoComplete="name"
                />
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="tel"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
                  placeholder="Phone (09xxxxxxxx)"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <button
                type="button"
                onClick={handlePay}
                disabled={paying || !payAllowed}
                title={payBlockedTitle}
                className="w-full py-4 bg-slate-900 text-white font-sora font-bold rounded-xl hover:bg-slate-800 transition-all shadow-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-slate-900 flex items-center justify-center gap-2"
              >
                {paying ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <CreditCard className="h-5 w-5" />
                    Pay with Chapa
                  </>
                )}
              </button>

              <p className="text-xs text-center text-gray-400">
                If payment is declined or cancelled, this order will not appear on the order desk.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
      <Footer />
      <ScanRequiredModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  )
}

export default OrderCheckoutPage
