import { OrderItem, OrderWithItems } from '../types/orders'

export type StationId = 'cashier' | 'kitchen' | 'barista'

const BARISTA_CATEGORY =
  /hot\s*drink|cold\s*drink|mojito|smoothie|juice|shake|tea|coffee|beverage|drink/i
const KITCHEN_CATEGORY =
  /food|cake|pastr|sandwich|brunch|breakfast|burger|toast|salad|bowl|plate/i

const BARISTA_NAME =
  /latte|espresso|macchiato|cappuccino|americano|mocha|coffee|tea|mojito|smoothie|juice|shake|lemonade|iced|frappe|affogato|cortado|flat white|matcha|chocolate ice|caramel ice/i

export function isBaristaCategory(categoryName: string | null | undefined): boolean {
  if (!categoryName) return false
  return BARISTA_CATEGORY.test(categoryName) && !KITCHEN_CATEGORY.test(categoryName)
}

export function isKitchenCategory(categoryName: string | null | undefined): boolean {
  if (!categoryName) return false
  if (KITCHEN_CATEGORY.test(categoryName)) return true
  // Pastries / cakes often sit under dessert names
  return false
}

export function classifyItemStation(
  productName: string,
  categoryName?: string | null
): 'barista' | 'kitchen' {
  if (categoryName) {
    if (isBaristaCategory(categoryName)) return 'barista'
    if (isKitchenCategory(categoryName)) return 'kitchen'
  }
  if (BARISTA_NAME.test(productName)) return 'barista'
  return 'kitchen'
}

export function orderHasStation(
  order: OrderWithItems,
  station: 'kitchen' | 'barista',
  categoryByProductId: Map<string, string>
): boolean {
  // Unknown lines: show on both so Accept never silently disappears
  if (!order.items.length) return true
  return order.items.some((item) => {
    const cat = item.product_id ? categoryByProductId.get(item.product_id) : null
    return classifyItemStation(item.product_name, cat) === station
  })
}

export function filterItemsForStation(
  items: OrderItem[],
  station: 'kitchen' | 'barista',
  categoryByProductId: Map<string, string>
): OrderItem[] {
  return items.filter((item) => {
    const cat = item.product_id ? categoryByProductId.get(item.product_id) : null
    return classifyItemStation(item.product_name, cat) === station
  })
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
    blurb: 'Drink tickets after accept',
    accent: 'bg-sky-600',
  },
}
