import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Product, DailyDiscount, DailySpecial } from '../types/database'
import { formatPrice } from '../lib/utils'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import DiscountBadge, { SpecialBadge } from './DiscountBadge'
import { calculateDiscountedPrice } from '../hooks/useSupabase'
import { useCart } from '../context/CartContext'
import { useTable } from '../context/TableContext'
import { createOrder } from '../lib/orders'
import TipPicker from './TipPicker'
import { resolveTip, tipNeedsWaiterName } from '../lib/tips'
import { canUsePayments, paymentsDisabledReason } from '../lib/payments'
import toast from 'react-hot-toast'
import ScanRequiredModal from './ScanRequiredModal'
import MenuImage from './MenuImage'

interface ProductCardProps {
  product: Product
  discount?: DailyDiscount | null
  special?: DailySpecial | null
  priority?: boolean
}

function getGallery(product: Product): string[] {
  const fromArray = (product.image_urls || []).filter(Boolean)
  if (fromArray.length > 0) return fromArray
  if (product.image_url) return [product.image_url]
  return []
}

const ProductCard = ({ product, discount, special, priority = false }: ProductCardProps) => {
  const discountedPrice = calculateDiscountedPrice(product.price, discount || null)
  const hasDiscount = Boolean(discount && discountedPrice < product.price)
  const effectivePrice = hasDiscount ? discountedPrice : product.price

  const { addItem } = useCart()
  const { tableNumber, hasServiceContext, isTakeaway } = useTable()
  const navigate = useNavigate()
  const [ordering, setOrdering] = useState(false)
  const [tipOpen, setTipOpen] = useState(false)
  const [waiterName, setWaiterName] = useState('')
  const [tipAmount, setTipAmount] = useState(0)
  const [customTip, setCustomTip] = useState('')
  const [scanOpen, setScanOpen] = useState(false)
  const [slide, setSlide] = useState(0)

  const gallery = getGallery(product)
  const currentSrc = gallery[slide] || gallery[0]

  const cartItem = {
    productId: product.id,
    name: product.name,
    price: effectivePrice,
    imageUrl: product.image_url || gallery[0] || null,
  }

  const handleAddToCart = () => {
    addItem(cartItem)
    toast.custom(
      (t) => (
        <div className="flex items-center gap-3 rounded-2xl bg-espresso-900 text-cream-50 pl-4 pr-2 py-3 shadow-xl">
          <span className="text-sm font-sans">{product.name} added to cart</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => toast.dismiss(t.id)}
            className="p-1.5 rounded-full hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ),
      { duration: 2500 }
    )
  }

  const payAllowed = canUsePayments(isTakeaway)
  const payBlockedTitle = paymentsDisabledReason(isTakeaway)

  const handleOrderNow = () => {
    if (!payAllowed) return
    if (!hasServiceContext) {
      setScanOpen(true)
      return
    }
    setTipOpen(true)
  }

  const confirmPay = async () => {
    setOrdering(true)
    try {
      const tip = resolveTip(waiterName, tipAmount)
      const order = await createOrder([{ ...cartItem, quantity: 1 }], {
        tableNumber: isTakeaway ? null : tableNumber,
        orderType: isTakeaway ? 'takeaway' : 'dine_in',
        waiterName: tip.waiterName,
        tipAmount: tip.tipAmount,
      })
      setTipOpen(false)
      navigate(`/order/checkout/${order.id}`)
    } catch (err) {
      const msg = (err as Error).message
      if (msg === 'NO_SERVICE_CONTEXT') setScanOpen(true)
      else toast.error(msg || 'Could not place order')
    } finally {
      setOrdering(false)
    }
  }

  return (
    <article className="group flex flex-col bg-white overflow-hidden rounded-2xl border border-cream-200">
      <div className="relative aspect-[4/5] overflow-hidden bg-cream-100">
        <MenuImage
          src={currentSrc}
          alt={product.name}
          priority={priority}
          className="absolute inset-0 h-full w-full"
        />

        {gallery.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setSlide((s) => (s - 1 + gallery.length) % gallery.length)
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-espresso-900/40 text-white hover:bg-espresso-900/60 transition-colors"
              aria-label="Previous image"
            >
              <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setSlide((s) => (s + 1) % gallery.length)
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 z-10 p-1.5 rounded-full bg-espresso-900/40 text-white hover:bg-espresso-900/60 transition-colors"
              aria-label="Next image"
            >
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </>
        )}

        <div className="absolute top-3 left-3 flex flex-col gap-2 z-10">
          {hasDiscount && discount && <DiscountBadge discount={discount} size="sm" />}
          {special && <SpecialBadge label={special.special_label} size="sm" />}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3 mb-1.5">
          <h3 className="text-lg sm:text-xl font-display font-medium text-espresso-900 leading-snug">
            {product.name}
          </h3>
          <span className="shrink-0 text-sm font-sans font-medium text-espresso-800 tabular-nums pt-1">
            {formatPrice(effectivePrice)}
          </span>
        </div>

        {hasDiscount && (
          <p className="text-xs text-espresso-400 line-through mb-1">{formatPrice(product.price)}</p>
        )}

        {product.description && (
          <p className="text-sm text-espresso-500 font-sans font-light leading-relaxed line-clamp-2 mb-4">
            {product.description}
          </p>
        )}

        <div className="mt-auto flex gap-2 pt-1">
          <button
            type="button"
            onClick={handleAddToCart}
            className="flex-1 py-2.5 px-3 border border-espresso-300 text-espresso-800 font-sans font-medium rounded-xl hover:bg-cream-100 transition-colors text-sm"
          >
            Add
          </button>
          <button
            type="button"
            onClick={handleOrderNow}
            disabled={ordering || !payAllowed}
            title={payBlockedTitle}
            className="flex-1 py-2.5 px-3 bg-espresso-800 text-cream-50 font-sans font-medium rounded-xl hover:bg-espresso-900 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-espresso-800"
          >
            {ordering ? '...' : 'Pay'}
          </button>
        </div>
      </div>
      <ScanRequiredModal open={scanOpen} onClose={() => setScanOpen(false)} />
      {tipOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-4 bg-black/40"
          onClick={() => setTipOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex justify-between items-center">
              <h3 className="font-sora font-bold text-slate-900">Tip before pay</h3>
              <button type="button" onClick={() => setTipOpen(false)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            <p className="text-sm font-sora text-slate-600">
              {product.name} · {formatPrice(effectivePrice)}
            </p>
            <TipPicker
              waiterName={waiterName}
              onWaiterName={setWaiterName}
              tipAmount={tipAmount}
              onTipAmount={setTipAmount}
              customTip={customTip}
              onCustomTip={setCustomTip}
            />
            <button
              type="button"
              onClick={confirmPay}
              disabled={ordering || tipNeedsWaiterName(waiterName, tipAmount)}
              className="w-full py-3 rounded-xl bg-espresso-800 text-cream-50 font-sora font-semibold disabled:opacity-50"
            >
              {ordering ? '...' : `Pay ${formatPrice(effectivePrice + (tipAmount > 0 ? tipAmount : 0))}`}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

export default ProductCard
