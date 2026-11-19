import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Armchair,
  Cake,
  Coffee,
  Droplets,
  Heart,
  Leaf,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { OrderItem } from '../types/orders'

export type CheckoutThemeId = 'hot' | 'cold' | 'mojito' | 'cake' | 'food' | 'mix'

type ThemeConfig = {
  id: CheckoutThemeId
  label: string
  tagline: string
  gradient: string
  glow: string
  accent: string
  Icon: typeof Coffee
  floatIcons: Array<typeof Coffee>
}

const THEMES: Record<Exclude<CheckoutThemeId, 'mix'>, ThemeConfig> = {
  hot: {
    id: 'hot',
    label: 'Something warm',
    tagline: 'A little heat, a little heart',
    gradient: 'from-rose-500 via-orange-400 to-amber-300',
    glow: 'bg-rose-300/40',
    accent: 'text-rose-950',
    Icon: Heart,
    floatIcons: [Heart, Coffee, Sparkles],
  },
  cold: {
    id: 'cold',
    label: 'Something cool',
    tagline: 'Chilled & refreshing',
    gradient: 'from-sky-600 via-cyan-400 to-teal-300',
    glow: 'bg-cyan-200/45',
    accent: 'text-sky-950',
    Icon: Droplets,
    floatIcons: [Droplets, Sparkles, Coffee],
  },
  mojito: {
    id: 'mojito',
    label: 'Fresh mojito vibes',
    tagline: 'Minty, bright, alive',
    gradient: 'from-lime-600 via-emerald-400 to-teal-300',
    glow: 'bg-lime-200/50',
    accent: 'text-emerald-950',
    Icon: Leaf,
    floatIcons: [Leaf, Droplets, Sparkles],
  },
  cake: {
    id: 'cake',
    label: 'Sweet treat',
    tagline: 'A slice of joy',
    gradient: 'from-fuchsia-500 via-pink-400 to-rose-300',
    glow: 'bg-pink-200/50',
    accent: 'text-fuchsia-950',
    Icon: Cake,
    floatIcons: [Cake, Heart, Sparkles],
  },
  food: {
    id: 'food',
    label: 'Good food',
    tagline: 'Made to satisfy',
    gradient: 'from-orange-600 via-amber-500 to-yellow-300',
    glow: 'bg-orange-200/45',
    accent: 'text-orange-950',
    Icon: UtensilsCrossed,
    floatIcons: [UtensilsCrossed, Sparkles, Heart],
  },
}

const MIX_THEME: ThemeConfig = {
  id: 'mix',
  label: 'A full spread',
  tagline: 'A little bit of everything',
  gradient: 'from-violet-600 via-fuchsia-500 to-amber-400',
  glow: 'bg-white/30',
  accent: 'text-violet-950',
  Icon: Sparkles,
  floatIcons: [Coffee, Cake, UtensilsCrossed, Leaf],
}

function bucketFromCategoryName(name: string): Exclude<CheckoutThemeId, 'mix'> | null {
  const n = name.toLowerCase()
  if (n.includes('mojito')) return 'mojito'
  if (n.includes('cake') || n.includes('pastr') || n.includes('dessert')) return 'cake'
  if (n.includes('food') || n.includes('sandwich') || n.includes('breakfast')) return 'food'
  if (n.includes('hot')) return 'hot'
  if (
    n.includes('cold') ||
    n.includes('smoothie') ||
    n.includes('juice') ||
    n.includes('shake')
  ) {
    return 'cold'
  }
  return null
}

function bucketFromProductName(name: string): Exclude<CheckoutThemeId, 'mix'> {
  const n = name.toLowerCase()
  if (/mojito|mint|mocktail/.test(n)) return 'mojito'
  if (/cake|pastry|brownie|croissant|cookie|tiramisu|cheesecake/.test(n)) return 'cake'
  if (
    /burger|sandwich|pizza|pasta|breakfast|omelette|fries|wrap|salad|toast|eggs/.test(n)
  ) {
    return 'food'
  }
  if (
    /iced|frappe|smoothie|juice|lemonade|shake|cold|affogato|milkshake/.test(n)
  ) {
    return 'cold'
  }
  if (/coffee|espresso|latte|cappuccino|macchiato|tea|americano|mocha|hot/.test(n)) {
    return 'hot'
  }
  return 'hot'
}

export function resolveCheckoutTheme(
  items: OrderItem[],
  categoryByProductId: Record<string, string>
): ThemeConfig {
  const buckets = new Set<Exclude<CheckoutThemeId, 'mix'>>()

  for (const item of items) {
    const fromCat =
      item.product_id && categoryByProductId[item.product_id]
        ? bucketFromCategoryName(categoryByProductId[item.product_id])
        : null
    buckets.add(fromCat || bucketFromProductName(item.product_name))
  }

  if (buckets.size === 0) return THEMES.hot
  if (buckets.size === 1) return THEMES[[...buckets][0]]
  return MIX_THEME
}

interface CheckoutOrderHeroProps {
  orderNumber: number
  items: OrderItem[]
  takeaway: boolean
  tableNumber: number | null
  retry?: boolean
}

export default function CheckoutOrderHero({
  orderNumber,
  items,
  takeaway,
  tableNumber,
  retry = false,
}: CheckoutOrderHeroProps) {
  const [categoryByProductId, setCategoryByProductId] = useState<Record<string, string>>({})

  useEffect(() => {
    const ids = items.map((i) => i.product_id).filter(Boolean) as string[]
    if (ids.length === 0) return

    let cancelled = false
    ;(async () => {
      const { data } = await supabase
        .from('products')
        .select('id, categories(name)')
        .in('id', ids)

      if (cancelled || !data) return

      const map: Record<string, string> = {}
      for (const row of data) {
        const cat = row.categories as { name: string } | { name: string }[] | null
        const name = Array.isArray(cat) ? cat[0]?.name : cat?.name
        if (name) map[row.id as string] = name
      }
      setCategoryByProductId(map)
    })()

    return () => {
      cancelled = true
    }
  }, [items])

  const theme = useMemo(
    () => resolveCheckoutTheme(items, categoryByProductId),
    [items, categoryByProductId]
  )

  const MainIcon = theme.Icon

  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${theme.gradient} px-6 pt-7 pb-8 text-center`}>
      <div className={`pointer-events-none absolute -top-16 -right-10 h-44 w-44 rounded-full ${theme.glow} blur-2xl`} />
      <div className={`pointer-events-none absolute -bottom-20 -left-12 h-48 w-48 rounded-full ${theme.glow} blur-3xl`} />

      {theme.floatIcons.map((FloatIcon, i) => (
        <motion.div
          key={`${theme.id}-float-${i}`}
          className="pointer-events-none absolute text-white/25"
          style={{
            left: `${12 + i * 22}%`,
            top: i % 2 === 0 ? '18%' : '58%',
          }}
          animate={{ y: [0, -10, 0], rotate: [0, i % 2 === 0 ? 8 : -8, 0] }}
          transition={{ duration: 3.2 + i * 0.35, repeat: Infinity, ease: 'easeInOut' }}
        >
          <FloatIcon className="h-7 w-7" strokeWidth={1.5} />
        </motion.div>
      ))}

      <motion.div
        key={theme.id}
        initial={{ opacity: 0, scale: 0.86, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
        className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/25 shadow-lg shadow-black/10 backdrop-blur-sm ring-1 ring-white/40"
      >
        <MainIcon className={`h-8 w-8 ${theme.accent}`} strokeWidth={2.25} />
      </motion.div>

      <motion.p
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="relative text-[11px] font-sora font-semibold uppercase tracking-[0.22em] text-white/85"
      >
        {theme.label}
      </motion.p>

      <motion.h1
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="relative mt-1 text-3xl font-sora font-bold text-white drop-shadow-sm"
      >
        Order #{orderNumber}
      </motion.h1>

      <div className="relative mt-3 flex flex-wrap items-center justify-center gap-2">
        {takeaway ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1 text-sm font-sora font-bold text-white backdrop-blur-sm">
            <ShoppingBag className="h-4 w-4" />
            Takeaway
          </span>
        ) : tableNumber != null ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-1 text-sm font-sora font-bold text-white backdrop-blur-sm">
            <Armchair className="h-4 w-4" />
            Table {tableNumber}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-sora font-semibold text-white backdrop-blur-sm">
          {items.reduce((n, i) => n + i.quantity, 0)} items
        </span>
      </div>

      <p className="relative mt-3 text-sm font-sora text-white/90">
        {retry ? 'Try paying again with Chapa' : theme.tagline}
      </p>
    </div>
  )
}
