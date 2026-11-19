import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat('en-ET', {
    style: 'currency',
    currency: 'ETB',
  }).format(price)
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** URL path for a menu category, e.g. Hot Drinks → /category/hot-drinks */
export function categoryPath(name: string): string {
  return `/category/${slugify(name)}`
}

/** Vite serves `public/` at site root — `public/foo.webp` must be `/foo.webp` for <img src>. */
export function resolveProductImageUrl(url: string | null | undefined): string {
  if (!url?.trim()) return ''
  const u = url.trim()
  if (u.startsWith('http://') || u.startsWith('https://')) return u
  let path = u
  if (path.startsWith('public/')) path = `/${path.slice('public/'.length)}`
  else if (!path.startsWith('/')) path = `/${path.replace(/^\.?\//, '')}`
  // Prefer optimized local JPEGs when we generated them alongside legacy .webp assets
  if (/\.webp$/i.test(path) && !path.includes('/menu/')) {
    return path.replace(/\.webp$/i, '.jpg')
  }
  return path
}
