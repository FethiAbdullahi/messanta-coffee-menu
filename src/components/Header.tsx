import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { ShoppingBag, Armchair, Instagram } from 'lucide-react'
import { cn } from '../lib/utils'
import { useCart } from '../context/CartContext'
import { useTable } from '../context/TableContext'

const INSTAGRAM_URL = 'https://www.instagram.com/unitedfurnitureaddis/'

interface HeaderProps {
  /** Use solid cream bar (for pages without a dark hero). */
  solid?: boolean
}

const Header = ({ solid = false }: HeaderProps) => {
  const [isScrolled, setIsScrolled] = useState(solid)
  const { itemCount } = useCart()
  const { tableNumber, hasServiceContext, isTakeaway } = useTable()

  useEffect(() => {
    if (solid) {
      setIsScrolled(true)
      return
    }
    const handleScroll = () => setIsScrolled(window.scrollY > 40)
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [solid])

  return (
    <header
      className={cn(
        'fixed top-0 left-0 right-0 z-50 transition-all duration-300',
        isScrolled || solid
          ? 'bg-cream-50/95 backdrop-blur-md border-b border-cream-200 shadow-sm'
          : 'bg-transparent'
      )}
    >
      <div className="container mx-auto px-4 sm:px-6 py-3 sm:py-4">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <img
              src="/Messenta.png"
              alt="Messanta Coffee"
              className={cn(
                'h-9 w-9 sm:h-10 sm:w-10 object-contain shrink-0 transition-opacity',
                !(isScrolled || solid) && 'brightness-0 invert'
              )}
              loading="eager"
              decoding="async"
              fetchPriority="high"
            />
            <span
              className={cn(
                'text-base sm:text-lg font-display font-medium tracking-wide truncate',
                isScrolled || solid ? 'text-espresso-900' : 'text-white'
              )}
            >
              Messanta Coffee
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {hasServiceContext && (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-sans font-medium',
                  isTakeaway
                    ? 'bg-espresso-800 text-cream-50'
                    : 'bg-espresso-700 text-cream-50'
                )}
              >
                {isTakeaway ? (
                  <>
                    <ShoppingBag className="h-3.5 w-3.5" />
                    Takeaway
                  </>
                ) : (
                  <>
                    <Armchair className="h-3.5 w-3.5" />
                    Table {tableNumber}
                  </>
                )}
              </span>
            )}

            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                'p-2 rounded-full transition-colors',
                isScrolled || solid
                  ? 'text-espresso-800 hover:bg-cream-200'
                  : 'text-white hover:bg-white/15'
              )}
              aria-label="Instagram"
            >
              <Instagram className="h-5 w-5" strokeWidth={1.5} />
            </a>

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('open-cart'))}
              className={cn(
                'relative p-2 rounded-full transition-colors',
                isScrolled || solid
                  ? 'text-espresso-800 hover:bg-cream-200'
                  : 'text-white hover:bg-white/15'
              )}
              aria-label="Open cart"
            >
              <ShoppingBag className="h-5 w-5" strokeWidth={1.5} />
              {itemCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-4.5 min-w-[1.125rem] px-1 bg-espresso-800 text-cream-50 text-[10px] font-semibold rounded-full flex items-center justify-center">
                  {itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}

export default Header
