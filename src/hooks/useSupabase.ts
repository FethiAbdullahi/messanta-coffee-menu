import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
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

  const fetchCategories = async () => {
    try {
      setLoading(true)
      
      if (isSupabaseConfigured()) {
        const { data, error } = await supabase
          .from('categories')
          .select('*')
          .order('order', { ascending: true })

        if (error) throw error
        setCategories(data || [])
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

  return { categories, loading, error, refetch: fetchCategories }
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
        let query = supabase
          .from('products')
          .select('*')
          .order('name', { ascending: true })

        if (forCategoryId) {
          query = query.eq('category_id', forCategoryId)
        }

        const { data, error: queryError } = await query

        if (queryError) throw queryError
        setProducts(data || [])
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
          let query = supabase
            .from('products')
            .select('*')
            .order('name', { ascending: true })

          if (categoryId) {
            query = query.eq('category_id', categoryId)
          }

          const { data, error: queryError } = await query
          if (cancelled) return
          if (queryError) throw queryError
          setProducts(data || [])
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
        const { data, error } = await supabase
          .from('daily_discounts')
          .select('*')
          .eq('is_active', true)
          .lte('start_date', today)
          .gte('end_date', today)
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
        const { data, error } = await supabase
          .from('daily_specials')
          .select('*')
          .eq('is_active', true)
          .eq('featured_date', today)
          .order('created_at', { ascending: false })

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
