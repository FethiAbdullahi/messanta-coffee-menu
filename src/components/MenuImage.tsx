import { useState } from 'react'
import { cn, resolveProductImageUrl } from '../lib/utils'

interface MenuImageProps {
  src: string | null | undefined
  alt: string
  className?: string
  /** Eager for above-the-fold; lazy for the rest */
  priority?: boolean
  sizes?: string
}

/**
 * Lightweight menu image with cream placeholder, async decode, and optional priority.
 */
export default function MenuImage({
  src,
  alt,
  className,
  priority = false,
  sizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
}: MenuImageProps) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const resolved = resolveProductImageUrl(src)

  if (!resolved || failed) {
    return (
      <div
        className={cn('flex items-center justify-center bg-cream-200', className)}
        aria-hidden
      >
        <span className="font-display text-3xl text-espresso-400">M</span>
      </div>
    )
  }

  return (
    <div className={cn('relative overflow-hidden bg-cream-100', className)}>
      {!loaded && <div className="absolute inset-0 animate-pulse bg-cream-200" />}
      <img
        src={resolved}
        alt={alt}
        sizes={sizes}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn(
          'h-full w-full object-cover transition-opacity duration-300',
          loaded ? 'opacity-100' : 'opacity-0'
        )}
      />
    </div>
  )
}
