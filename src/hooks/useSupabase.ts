import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { loadPublicMenu } from '../lib/publicMenu'
import { Category, Product, DailyDiscount, DailySpecial } from '../types/database'
import { demoCategories, demoProducts } from '../data/demoData'

// Helper to check if Supabase is configured
const isSupabaseConfigured = () => {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  return supabaseUrl && supabaseKey && !supabaseUrl.includes('placeholder')
}

export function useCategories() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchCategories()
  }, [])

  const fetchCategories = async (force = false) => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const menu = await loadPublicMenu(force)
        setCategories(menu.categories)
      } else {
        setCategories(demoCategories)
      }
    } catch (err) {
      setCategories(demoCategories)
      setError(null)
    } finally {
      setLoading(false)
    }
  }

  return { categories, loading, error, refetch: () => fetchCategories(true) }
}

export function useProducts(categoryId?: string) {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** Category id the current `products` array belongs to — prevents cross-category flashes */
  const [loadedCategoryId, setLoadedCategoryId] = useState<string | undefined | null>(null)

  const fetchProducts = async (forCategoryId?: string) => {
    try {
      setLoading(true)
      // Drop previous category items immediately so they never flash under a new title
      setProducts([])
      setLoadedCategoryId(null)

      if (isSupabaseConfigured()) {
        const menu = await loadPublicMenu(true)
        let rows = menu.products
        if (forCategoryId) rows = rows.filter((product) => product.category_id === forCategoryId)
        setProducts(rows)
        setLoadedCategoryId(forCategoryId ?? null)
      } else {
        let filteredProducts = [...demoProducts]
        if (forCategoryId) {
          filteredProducts = filteredProducts.filter(
            (product) => product.category_id === forCategoryId
          )
        }
        filteredProducts.sort((a, b) => a.name.localeCompare(b.name))
        setProducts(filteredProducts)
        setLoadedCategoryId(forCategoryId ?? null)
      }
      setError(null)
    } catch {
      let filteredProducts = [...demoProducts]
      if (forCategoryId) {
        filteredProducts = filteredProducts.filter(
          (product) => product.category_id === forCategoryId
        )
      }
      filteredProducts.sort((a, b) => a.name.localeCompare(b.name))
      setProducts(filteredProducts)
      setLoadedCategoryId(forCategoryId ?? null)
      setError(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      setLoading(true)
      setProducts([])
      setLoadedCategoryId(null)

      try {
        if (isSupabaseConfigured()) {
          const menu = await loadPublicMenu(true)
          const rows = categoryId
            ? menu.products.filter((product) => product.category_id === categoryId)
            : menu.products
          if (cancelled) return
          setProducts(rows)
          setLoadedCategoryId(categoryId ?? null)
        } else {
          let filteredProducts = [...demoProducts]
          if (categoryId) {
            filteredProducts = filteredProducts.filter(
              (product) => product.category_id === categoryId
            )
          }
          filteredProducts.sort((a, b) => a.name.localeCompare(b.name))
          if (cancelled) return
          setProducts(filteredProducts)
          setLoadedCategoryId(categoryId ?? null)
        }
        if (!cancelled) setError(null)
      } catch {
        if (cancelled) return
        let filteredProducts = [...demoProducts]
        if (categoryId) {
          filteredProducts = filteredProducts.filter(
            (product) => product.category_id === categoryId
          )
        }
        filteredProducts.sort((a, b) => a.name.localeCompare(b.name))
        setProducts(filteredProducts)
        setLoadedCategoryId(categoryId ?? null)
        setError(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [categoryId])

  const productsMatchCategory =
    !categoryId || loadedCategoryId === categoryId

  return {
    products: productsMatchCategory ? products : [],
    loading: loading || !productsMatchCategory,
    error,
    refetch: () => fetchProducts(categoryId),
  }
}

export function useDailyDiscounts() {
  const [discounts, setDiscounts] = useState<DailyDiscount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchDiscounts()
  }, [])

  const fetchDiscounts = async () => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const today = new Date().toISOString().split('T')[0]
        const menu = await loadPublicMenu(true)
        setDiscounts(
          menu.discounts.filter(
            (discount) =>
              discount.is_active && discount.start_date <= today && discount.end_date >= today
          )
        )
      } else {
        setDiscounts([])
      }
    } catch (err) {
      console.error('Error fetching discounts:', err)
      setDiscounts([])
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return { discounts, loading, error, refetch: fetchDiscounts }
}

export function useAllDiscounts() {
  const [discounts, setDiscounts] = useState<DailyDiscount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchDiscounts()
  }, [])

  const fetchDiscounts = async () => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase
          .from('daily_discounts')
          .select('*')
          .order('created_at', { ascending: false })

        if (error) throw error
        setDiscounts(data || [])
      } else {
        setDiscounts([])
      }
    } catch (err) {
      console.error('Error fetching discounts:', err)
      setDiscounts([])
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return { discounts, loading, error, refetch: fetchDiscounts }
}

export function useDailySpecials() {
  const [specials, setSpecials] = useState<DailySpecial[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchSpecials()
  }, [])

  const fetchSpecials = async () => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const today = new Date().toISOString().split('T')[0]
        const menu = await loadPublicMenu(true)
        setSpecials(
          menu.specials.filter((special) => special.is_active && special.featured_date === today)
        )
      } else {
        setSpecials([])
      }
    } catch (err) {
      console.error('Error fetching specials:', err)
      setSpecials([])
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return { specials, loading, error, refetch: fetchSpecials }
}

export function useAllSpecials() {
  const [specials, setSpecials] = useState<DailySpecial[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchSpecials()
  }, [])

  const fetchSpecials = async () => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase
          .from('daily_specials')
          .select('*')
          .order('featured_date', { ascending: false })

        if (error) throw error
        setSpecials(data || [])
      } else {
        setSpecials([])
      }
    } catch (err) {
      console.error('Error fetching specials:', err)
      setSpecials([])
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return { specials, loading, error, refetch: fetchSpecials }
}

// Get discount for a specific product
export function getProductDiscount(productId: string, discounts: DailyDiscount[]): DailyDiscount | null {
  return discounts.find(d => d.product_id === productId) || null
}

// Get special label for a specific product
export function getProductSpecial(productId: string, specials: DailySpecial[]): DailySpecial | null {
  return specials.find(s => s.product_id === productId) || null
}

// Calculate discounted price
export function calculateDiscountedPrice(price: number, discount: DailyDiscount | null): number {
  if (!discount) return price
  
  if (discount.discount_percentage) {
    return price * (1 - discount.discount_percentage / 100)
  }
  
  if (discount.discount_amount) {
    return Math.max(0, price - discount.discount_amount)
  }
  
  return price
}
