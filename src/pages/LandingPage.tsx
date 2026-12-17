import { useDeferredValue, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import Header from '../components/Header'
import Footer from '../components/Footer'
import ProductCard from '../components/ProductCard'
import { useCategories, useProducts, useDailyDiscounts, useDailySpecials } from '../hooks/useSupabase'
import { getProductDiscount, getProductSpecial } from '../hooks/useSupabase'
import { pickSignatureDrinks, categoryCoverImage } from '../lib/signatureDrinks'
import { cn, categoryPath } from '../lib/utils'
import MenuImage from '../components/MenuImage'

const LandingPage = () => {
  const navigate = useNavigate()
  const { categories, loading: categoriesLoading } = useCategories()
  const { products: allProducts, loading: productsLoading } = useProducts()
  const { discounts } = useDailyDiscounts()
  const { specials } = useDailySpecials()
  const [activePill, setActivePill] = useState<'signature' | string>('signature')
  const [searchQuery, setSearchQuery] = useState('')
  const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase())

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [categories]
  )

  const signatureDrinks = useMemo(
    () => pickSignatureDrinks(allProducts),
    [allProducts]
  )

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const cat of categories) map.set(cat.id, cat.name)
    return map
  }, [categories])

  const searchResults = useMemo(() => {
    if (!deferredQuery) return []
    return allProducts.filter((p) => {
      const name = p.name?.toLowerCase() || ''
      const desc = p.description?.toLowerCase() || ''
      const cat = (categoryNameById.get(p.category_id) || '').toLowerCase()
      return name.includes(deferredQuery) || desc.includes(deferredQuery) || cat.includes(deferredQuery)
    })
  }, [allProducts, deferredQuery, categoryNameById])

  const isSearching = deferredQuery.length > 0

  const scrollTo = (id: string) => {
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const onPill = (key: 'signature' | string, categoryName?: string) => {
    setActivePill(key)
    if (key === 'signature') scrollTo('signature')
    else if (categoryName) navigate(categoryPath(categoryName))
  }

  if (categoriesLoading || productsLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cream-50">
        <div className="text-center">
          <div className="mx-auto mb-3 h-8 w-8 rounded-full border-2 border-espresso-300 border-t-espresso-800 animate-spin" />
          <p className="text-sm font-sans font-light text-espresso-500">Loading menu…</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-cream-50">
      <Header />

      {/* Hero — slightly taller café band; framed so Messanta sign stays in view */}
      <section
        id="home"
        className="relative w-full aspect-[16/9] max-h-[min(52svh,520px)] min-h-[280px] sm:min-h-[320px] bg-espresso-900 overflow-hidden"
      >
        <img
          src="/messanta-hero.jpg"
          alt="Messanta Coffee"
          width={1024}
          height={576}
          className="absolute inset-0 h-full w-full object-cover object-[68%_22%]"
          loading="eager"
          decoding="async"
          fetchPriority="high"
          sizes="100vw"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-espresso-900/60 via-transparent to-espresso-900/10" />
        <div className="absolute inset-x-0 bottom-0 z-10 px-4 sm:px-8 pb-5 sm:pb-7">
          <h1 className="font-display font-light text-white text-3xl sm:text-4xl md:text-5xl tracking-wide drop-shadow-sm">
            Our Menu
          </h1>
          <div className="mt-2.5 h-px w-12 sm:w-14 bg-white/85" />
        </div>
      </section>

      {/* Search + category pills */}
      <div className="sticky top-[57px] z-30 bg-cream-50/95 backdrop-blur-md border-b border-cream-200">
        <div className="container mx-auto px-4 sm:px-6 py-3 space-y-3">
          <label className="relative block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-espresso-400"
              strokeWidth={1.5}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search the menu…"
              className="w-full rounded-xl border border-cream-300 bg-white pl-10 pr-10 py-2.5 text-sm font-sans text-espresso-900 placeholder:text-espresso-400 focus:outline-none focus:ring-2 focus:ring-espresso-800/20 focus:border-espresso-400"
              aria-label="Search menu items"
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

          {!isSearching && (
            <div className="overflow-x-auto">
              <div className="flex items-center gap-2 min-w-max pb-0.5">
                <button
                  type="button"
                  onClick={() => onPill('signature')}
                  className={cn(
                    'px-4 py-2 rounded-full text-sm font-sans font-medium border transition-colors',
                    activePill === 'signature'
                      ? 'bg-espresso-800 text-cream-50 border-espresso-800'
                      : 'bg-cream-50 text-espresso-700 border-cream-300 hover:border-espresso-400'
                  )}
                >
                  Signature
                </button>
                {sortedCategories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onPill(cat.id, cat.name)}
                    className={cn(
                      'px-4 py-2 rounded-full text-sm font-sans font-medium border transition-colors',
                      activePill === cat.id
                        ? 'bg-espresso-800 text-cream-50 border-espresso-800'
                        : 'bg-cream-50 text-espresso-700 border-cream-300 hover:border-espresso-400'
                    )}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {isSearching ? (
        <section id="search-results" className="scroll-mt-28 py-10 sm:py-14 pb-16 sm:pb-24">
          <div className="container mx-auto px-4 sm:px-6">
            <h2 className="font-display font-light text-2xl sm:text-3xl text-espresso-900 mb-2">
              Search results
            </h2>
            <p className="text-sm font-sans font-light text-espresso-500 mb-8">
              {searchResults.length === 0
                ? `No items match “${searchQuery.trim()}”`
                : `${searchResults.length} ${searchResults.length === 1 ? 'item' : 'items'} for “${searchQuery.trim()}”`}
            </p>
            {searchResults.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                {searchResults.map((product, i) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    discount={getProductDiscount(product.id, discounts)}
                    special={getProductSpecial(product.id, specials)}
                    priority={i < 3}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Signature Drinks */}
          {signatureDrinks.length > 0 && (
            <section id="signature" className="scroll-mt-28 py-14 sm:py-20">
              <div className="container mx-auto px-4 sm:px-6">
                <h2 className="font-display font-light text-3xl sm:text-4xl text-espresso-900 mb-8 sm:mb-10">
                  Messanta Signature Items
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                  {signatureDrinks.map((product, i) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      discount={getProductDiscount(product.id, discounts)}
                      special={getProductSpecial(product.id, specials)}
                      priority={i < 3}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Full Menu */}
          <section id="full-menu" className="scroll-mt-28 pb-16 sm:pb-24">
            <div className="container mx-auto px-4 sm:px-6">
              <div className="flex items-end gap-4 mb-8 sm:mb-10">
                <h2 className="font-display font-light text-3xl sm:text-4xl text-espresso-900">
                  Full Menu
                </h2>
                <div className="flex-1 mb-2 h-px bg-cream-300" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {sortedCategories.map((cat, i) => {
                  const cover = categoryCoverImage(cat.name)
                  const count = allProducts.filter((p) => p.category_id === cat.id).length
                  return (
                    <Link
                      key={cat.id}
                      to={categoryPath(cat.name)}
                      className="group relative block aspect-[4/5] sm:aspect-[5/6] overflow-hidden rounded-2xl"
                    >
                      <MenuImage
                        src={cover}
                        alt={cat.name}
                        priority={i < 2}
                        className="absolute inset-0 h-full w-full"
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-espresso-900/80 via-espresso-900/15 to-transparent pointer-events-none" />
                      <div className="absolute bottom-0 left-0 right-0 p-5">
                        <p className="font-display text-2xl text-white tracking-wide">{cat.name}</p>
                        <p className="text-xs font-sans font-light text-white/70 mt-0.5">
                          {count} {count === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                    </Link>
                  )
                })}
              </div>
            </div>
          </section>
        </>
      )}

      <Footer />
    </div>
  )
}

export default LandingPage
