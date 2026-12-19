import { OrderItem, OrderWithItems } from '../types/orders'

export type StationId = 'cashier' | 'kitchen' | 'barista' | 'juice'
/** Prep stations that receive tickets after cashier Accept */
export type PrepStationId = 'kitchen' | 'barista' | 'juice'

export const PREP_STATIONS: PrepStationId[] = ['kitchen', 'barista', 'juice']

/** Food only → kitchen */
const KITCHEN_CATEGORY = /^(food)$|sandwich|brunch|breakfast|burger|toast|salad|bowl|plate/i

/** Hot & cold coffee/tea drinks → barista */
const BARISTA_CATEGORY = /hot\s*drink|cold\s*drink/i

/** Cakes, pastries, smoothies, juices, mojitos, lemonades, healthy shakes → juice maker */
const JUICE_CATEGORY =
  /cake|pastr|smoothie|juice|mojito|lemonade|healthy\s*shake|shake/i

const JUICE_NAME =
  /cake|pastr|cheesecake|opera|brownie|cookie|croissant|muffin|smoothie|juice|mojito|lemonade|shake|falooda|lassi/i

const BARISTA_NAME =
  /latte|espresso|macchiato|cappuccino|americano|mocha|coffee|tea|iced\s*coffee|frappe|affogato|cortado|flat white|matcha|macchiato/i

const KITCHEN_NAME =
  /sandwich|burger|toast|salad|bowl|falafel|ful|egg|omelette|omelet|breakfast|plate|wrap|panini/i

export function classifyItemStation(
  productName: string,
  categoryName?: string | null
): PrepStationId {
  const cat = categoryName?.trim() || ''

  if (cat) {
    // Order matters: juice categories before broad "drink" / food fallbacks
    if (JUICE_CATEGORY.test(cat) && !BARISTA_CATEGORY.test(cat)) return 'juice'
    if (BARISTA_CATEGORY.test(cat)) return 'barista'
    if (KITCHEN_CATEGORY.test(cat) && !JUICE_CATEGORY.test(cat)) return 'kitchen'
  }

  if (JUICE_NAME.test(productName) && !BARISTA_NAME.test(productName)) return 'juice'
  if (BARISTA_NAME.test(productName)) return 'barista'
  if (KITCHEN_NAME.test(productName)) return 'kitchen'

  // Default unknowns to kitchen so savory plates never vanish
  return 'kitchen'
}

export function orderHasStation(
  order: OrderWithItems,
  station: PrepStationId,
  categoryByProductId: Map<string, string>
): boolean {
  // Unknown lines: show on all prep boards so Accept never silently disappears
  if (!order.items.length) return true
  return order.items.some((item) => {
    const cat = item.product_id ? categoryByProductId.get(item.product_id) : null
    return classifyItemStation(item.product_name, cat) === station
  })
}

export function filterItemsForStation(
  items: OrderItem[],
  station: PrepStationId,
  categoryByProductId: Map<string, string>
): OrderItem[] {
  return items.filter((item) => {
    const cat = item.product_id ? categoryByProductId.get(item.product_id) : null
    return classifyItemStation(item.product_name, cat) === station
  })
}

export function prepStationsForOrder(
  order: OrderWithItems,
  categoryByProductId: Map<string, string>
): PrepStationId[] {
  return PREP_STATIONS.filter((s) => orderHasStation(order, s, categoryByProductId))
}

export const STATION_META: Record<
  StationId,
  { label: string; blurb: string; accent: string }
> = {
  cashier: {
    label: 'Cashier',
    blurb: 'Accept paid orders · watch progress',
    accent: 'bg-emerald-600',
  },
  kitchen: {
    label: 'Kitchen',
    blurb: 'Food tickets after accept',
    accent: 'bg-amber-500',
  },
  barista: {
    label: 'Barista',
    blurb: 'Hot & cold drinks after accept',
    accent: 'bg-sky-600',
  },
  juice: {
    label: 'Juice & Pastry',
    blurb: 'Cakes, juices, mojitos & shakes',
    accent: 'bg-rose-500',
  },
}
