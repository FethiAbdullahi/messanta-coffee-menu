import { useMemo, useState } from 'react'
import { Check, Image as ImageIcon, Search } from 'lucide-react'
import { Category, Product } from '../types/database'
import { cn, formatPrice, resolveProductImageUrl } from '../lib/utils'

interface SingleProps {
  products: Product[]
  categories?: Category[]
  multiple?: false
  value: string
  onChange: (productId: string) => void
  excludeIds?: string[]
  label?: string
  required?: boolean
}

interface MultiProps {
  products: Product[]
  categories?: Category[]
  multiple: true
  value: string[]
  onChange: (productIds: string[]) => void
  excludeIds?: string[]
  label?: string
  required?: boolean
}

type ProductImagePickerProps = SingleProps | MultiProps

/**
 * Visual product picker — thumbnails + name so staff can choose by look.
 * Supports single select (discounts/specials) and multi select (signature).
 */
export default function ProductImagePicker(props: ProductImagePickerProps) {
  const {
    products,
    categories = [],
    excludeIds = [],
    label = 'Product',
    required = false,
    multiple = false,
  } = props

  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<string | 'all'>('all')

  const selectedIds = useMemo(() => {
    if (multiple) return new Set((props as MultiProps).value)
    const v = (props as SingleProps).value
    return v ? new Set([v]) : new Set<string>()
  }, [multiple, props])

  const excluded = useMemo(() => new Set(excludeIds), [excludeIds])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products
      .filter((p) => !excluded.has(p.id) || selectedIds.has(p.id))
      .filter((p) => (categoryFilter === 'all' ? true : p.category_id === categoryFilter))
      .filter((p) => {
        if (!q) return true
        const cat = categories.find((c) => c.id === p.category_id)?.name || ''
        return p.name.toLowerCase().includes(q) || cat.toLowerCase().includes(q)
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [products, excluded, selectedIds, categoryFilter, query, categories])

  const toggle = (productId: string) => {
    if (multiple) {
      const current = (props as MultiProps).value
      const next = current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId]
      ;(props as MultiProps).onChange(next)
      return
    }
    const single = props as SingleProps
    single.onChange(single.value === productId ? '' : productId)
  }

  const selectedCount = selectedIds.size
  const selectedNames = products
    .filter((p) => selectedIds.has(p.id))
    .map((p) => p.name)
    .slice(0, 3)
    .join(', ')

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-sora font-semibold uppercase tracking-wider text-slate-500">
          {label}
          {multiple && (
            <span className="ml-2 normal-case tracking-normal font-normal text-slate-400">
              tap to select many
            </span>
          )}
          {required && selectedCount === 0 && (
            <span className="ml-2 normal-case tracking-normal font-normal text-rose-500">
              required
            </span>
          )}
        </label>
        {selectedCount > 0 && (
          <span className="text-xs font-sora text-teal-700 truncate max-w-[55%]">
            {multiple
              ? `${selectedCount} selected${selectedNames ? ` · ${selectedNames}${selectedCount > 3 ? '…' : ''}` : ''}`
              : `Selected: ${selectedNames}`}
          </span>
        )}
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name…"
          className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-sora focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-400"
        />
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={cn(
              'shrink-0 px-3 py-1.5 rounded-full text-xs font-sora font-medium border transition-colors',
              categoryFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            )}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={cn(
                'shrink-0 px-3 py-1.5 rounded-full text-xs font-sora font-medium border transition-colors',
                categoryFilter === cat.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/50 p-2">
        {filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-400 font-sora">No products match</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {filtered.map((product) => {
              const img = resolveProductImageUrl(product.image_url || product.image_urls?.[0])
              const isSelected = selectedIds.has(product.id)
              const catName = categories.find((c) => c.id === product.category_id)?.name
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => toggle(product.id)}
                  className={cn(
                    'group relative text-left rounded-xl border overflow-hidden bg-white transition-all',
                    isSelected
                      ? 'border-teal-500 ring-2 ring-teal-500/30 shadow-md'
                      : 'border-slate-200 hover:border-slate-300 hover:shadow-sm'
                  )}
                >
                  <div className="aspect-square bg-slate-100 relative">
                    {img ? (
                      <img
                        src={img}
                        alt={product.name}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <ImageIcon className="h-7 w-7 text-slate-300" />
                      </div>
                    )}
                    {isSelected && (
                      <span className="absolute top-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full bg-teal-600 text-white shadow">
                        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                      </span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="text-xs font-sora font-semibold text-slate-900 line-clamp-2 leading-snug">
                      {product.name}
                    </p>
                    <p className="mt-0.5 text-[10px] font-sora text-slate-500 truncate">
                      {formatPrice(product.price)}
                      {catName ? ` · ${catName}` : ''}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
