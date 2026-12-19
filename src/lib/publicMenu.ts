import { supabase } from './supabase'
import { Category, DailyDiscount, DailySpecial, Product } from '../types/database'

export type PublicMenu = {
  categories: Category[]
  products: Product[]
  discounts: DailyDiscount[]
  specials: DailySpecial[]
}

const emptyMenu: PublicMenu = {
  categories: [],
  products: [],
  discounts: [],
  specials: [],
}

let pending: Promise<PublicMenu> | null = null

/** Menu names, prices, and photos. This does not open the database tables. */
export function loadPublicMenu(force = false): Promise<PublicMenu> {
  if (force) pending = null
  if (!pending) {
    const request = Promise.resolve(supabase.rpc('public_menu')).then(({ data, error }) => {
      if (error) throw error
      const body = (data || {}) as Partial<PublicMenu>
      return {
        categories: body.categories || [],
        products: body.products || [],
        discounts: body.discounts || [],
        specials: body.specials || [],
      }
    }).catch((error: unknown) => {
      pending = null
      throw error
    })
    pending = request
  }
  return pending
}

export { emptyMenu }
