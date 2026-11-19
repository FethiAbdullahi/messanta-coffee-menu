import { Product } from '../types/database'

/**
 * Signature drinks for the home page — controlled in Admin → Signature.
 * Ordered by signature_order, then name.
 */
function isSignatureFlag(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === 't'
}

export function pickSignatureDrinks(products: Product[]): Product[] {
  return products
    .filter((p) => isSignatureFlag(p.is_signature))
    .sort(
      (a, b) =>
        (Number(a.signature_order) || 0) - (Number(b.signature_order) || 0) ||
        a.name.localeCompare(b.name)
    )
}

/** Representative cover image per category for Full Menu cards. */
export function categoryCoverImage(categoryName: string): string {
  const n = categoryName.toLowerCase()
  if (n.includes('hot')) return '/hot-caramel.jpg'
  if (n.includes('cold')) return '/iced-latte.jpg'
  if (n.includes('mojito')) return '/Orange.jpg'
  if (n.includes('smoothie') || n.includes('juice')) return '/menu/avocado-pineapple-smoothie-1.jpg'
  if (n.includes('cake') || n.includes('pastr') || n.includes('dessert')) {
    return '/menu/chocolate-cake-1.jpg'
  }
  if (n.includes('food')) return '/menu/avocado-and-tuna-sandwich-1.jpg'
  return '/delicious-coffee-cup-indoors.jpg'
}
