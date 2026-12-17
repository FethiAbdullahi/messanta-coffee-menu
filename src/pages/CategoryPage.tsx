import { useDeferredValue, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, Search, X } from 'lucide-react'
import Header from '../components/Header'
import Footer from '../components/Footer'
import ProductCard from '../components/ProductCard'
import { useCategories, useProducts, useDailyDiscounts, useDailySpecials } from '../hooks/useSupabase'
import { getProductDiscount, getProductSpecial } from '../hooks/useSupabase'
import { slugify } from '../lib/utils'

const CategoryPage = () => {
  const { categorySlug } = useParams<{ categorySlug: string }>()
  const { categories, loading: categoriesLoading } = useCategories()
  const { discounts } = useDailyDiscounts()
  const { specials } = useDailySpecials()
  const [searchQuery, setSearchQuery] = useState('')
  const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase())

  const category = useMemo(() => {
    if (!categorySlug) return undefined
    return categories.find(
      (cat) => slugify(cat.name) === categorySlug || cat.id === categorySlug
    )
  }, [categories, categorySlug])

  const { products, loading: productsLoading } = useProducts(category?.id)

  // Only ever show products that belong to this category (belt + suspenders)
  const visibleProducts = useMemo(() => {
    if (!category) return []
    const inCategory = products.filter((p) => p.category_id === category.id)
    if (!deferredQuery) return inCategory
    return inCategory.filter((p) => {
      const name = p.name?.toLowerCase() || ''
      const desc = p.description?.toLowerCase() || ''
      return name.includes(deferredQuery) || desc.includes(deferredQuery)
    })
  }, [products, category, deferredQuery])

  const showLoading =
    categoriesLoading ||
    !categorySlug ||
    (Boolean(category) && productsLoading) ||
    // Categories loaded but slug not resolved yet
    (!categoriesLoading && Boolean(categorySlug) && !category)

  if (showLoading) {
    return (
      <div className="min-h-screen bg-cream-50">
        <Header solid />
        <div className="pt-32 pb-16 flex justify-center">
          <div className="h-8 w-8 rounded-full border-2 border-espresso-300 border-t-espresso-800 animate-spin" />
        </div>
        <Footer />
      </div>
    )
  }

  if (!category) {
    return (
      <div className="min-h-screen bg-cream-50">
        <Header solid />
        <div className="pt-32 pb-16 px-4 text-center">
          <h1 className="font-display text-3xl text-espresso-900 mb-3">Category not found</h1>
          <Link
            to="/"
            className="inline-flex items-center text-sm font-sans text-espresso-600 hover:text-espresso-900"
          >
            <ArrowLeft className="h-4 w-4 mr-2" strokeWidth={1.5} />
            Back to menu
          </Link>
        </div>
        <Footer />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-cream-50" key={category.id}>
      <Header solid />

      <section className="pt-28 sm:pt-32 pb-10 sm:pb-12 border-b border-cream-200 bg-cream-100/60">
        <div className="container mx-auto px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center text-sm font-sans font-light text-espresso-600 hover:text-espresso-900 mb-6 transition-colors"
          >
            <ArrowLeft className="h-4 w-4 mr-2" strokeWidth={1.5} />
            Back to menu
          </Link>
          <h1 className="font-display font-light text-4xl sm:text-5xl text-espresso-900 tracking-wide">
            {category.name}
          </h1>
          {category.description && (
            <p className="mt-3 max-w-xl text-sm sm:text-base font-sans font-light text-espresso-500">
              {category.description}
            </p>
          )}
          <label className="relative block mt-6 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-espresso-400"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search in ${category.name}…`}
              className="w-full rounded-xl border border-cream-300 bg-white pl-10 pr-10 py-2.5 text-sm font-sans text-espresso-900 placeholder:text-espresso-400 focus:outline-none focus:ring-2 focus:ring-espresso-800/20 focus:border-espresso-400"
              aria-label={`Search in ${category.name}`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-espresso-400 hover:text-espresso-800 hover:bg-cream-100"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            )}
          </label>
        </div>
      </section>

      <section className="py-12 sm:py-16">
        <div className="container mx-auto px-4 sm:px-6">
          {visibleProducts.length === 0 ? (
            <p className="text-center text-sm font-sans font-light text-espresso-500 py-16">
              {deferredQuery
                ? `No items match “${searchQuery.trim()}” in ${category.name}.`
                : 'No products in this category yet.'}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 sm:gap-8">
              {visibleProducts.map((product, index) => (
                <ProductCard
                  key={`${category.id}-${product.id}`}
                  product={product}
                  discount={getProductDiscount(product.id, discounts)}
                  special={getProductSpecial(product.id, specials)}
                  priority={index < 4}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <Footer />
    </div>
  )
}

export default CategoryPage
