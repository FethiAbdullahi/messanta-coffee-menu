import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react'
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom'

const STORAGE_KEY = 'messanta_service_context'
export const MIN_TABLE = 1
/** Highest table number guests can scan (raise when the café adds tables). */
export const MAX_TABLE = 50
/** Default set of printed table QRs (tables 1…N). */
export const DEFAULT_TABLE_QR_COUNT = 30

export type ServiceMode = 'table' | 'takeaway'

export interface ServiceContext {
  mode: ServiceMode
  tableNumber: number | null
}

export function parseTable(value: unknown): number | null {
  const n = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10)
  if (!Number.isFinite(n) || n < MIN_TABLE || n > MAX_TABLE) return null
  return n
}

function readStored(): ServiceContext | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      // migrate old key
      const legacy = parseTable(sessionStorage.getItem('messanta_table_number'))
      if (legacy != null) return { mode: 'table', tableNumber: legacy }
      return null
    }
    const parsed = JSON.parse(raw) as ServiceContext
    if (parsed?.mode === 'takeaway') return { mode: 'takeaway', tableNumber: null }
    if (parsed?.mode === 'table') {
      const n = parseTable(parsed.tableNumber)
      return n != null ? { mode: 'table', tableNumber: n } : null
    }
  } catch {
    /* ignore */
  }
  return null
}

interface TableContextValue {
  mode: ServiceMode | null
  tableNumber: number | null
  /** True when guest scanned a table QR or the front-desk takeaway QR */
  hasServiceContext: boolean
  /** @deprecated use hasServiceContext */
  hasTable: boolean
  isTakeaway: boolean
  setTableNumber: (n: number | null) => void
  setTakeaway: () => void
  clearServiceContext: () => void
  clearTable: () => void
}

const TableContext = createContext<TableContextValue | null>(null)

export function TableProvider({ children }: { children: ReactNode }) {
  const [ctx, setCtx] = useState<ServiceContext | null>(() => readStored())

  const persist = useCallback((next: ServiceContext | null) => {
    setCtx(next)
    try {
      if (next == null) {
        sessionStorage.removeItem(STORAGE_KEY)
        sessionStorage.removeItem('messanta_table_number')
      } else {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
        if (next.mode === 'table' && next.tableNumber != null) {
          sessionStorage.setItem('messanta_table_number', String(next.tableNumber))
        } else {
          sessionStorage.removeItem('messanta_table_number')
        }
      }
    } catch {
      /* ignore */
    }
  }, [])

  const setTableNumber = useCallback(
    (n: number | null) => {
      const valid = n == null ? null : parseTable(n)
      if (valid == null) persist(null)
      else persist({ mode: 'table', tableNumber: valid })
    },
    [persist]
  )

  const setTakeaway = useCallback(() => {
    persist({ mode: 'takeaway', tableNumber: null })
  }, [persist])

  const clearServiceContext = useCallback(() => persist(null), [persist])
  const clearTable = clearServiceContext

  const hasServiceContext = ctx != null
  const isTakeaway = ctx?.mode === 'takeaway'
  const tableNumber = ctx?.mode === 'table' ? ctx.tableNumber : null

  return (
    <TableContext.Provider
      value={{
        mode: ctx?.mode ?? null,
        tableNumber,
        hasServiceContext,
        hasTable: hasServiceContext,
        isTakeaway,
        setTableNumber,
        setTakeaway,
        clearServiceContext,
        clearTable,
      }}
    >
      {children}
    </TableContext.Provider>
  )
}

export function useTable() {
  const ctx = useContext(TableContext)
  if (!ctx) throw new Error('useTable must be used within TableProvider')
  return ctx
}

/** Common misspellings printed on QR stickers still unlock takeaway pay. */
const TAKEAWAY_SLUGS = new Set([
  'takeaway',
  'takaway',
  'take-away',
  'take_away',
  'takeayway',
  'takeyaway',
])

function isTakeawaySlug(value: string | null | undefined): boolean {
  if (!value) return false
  const normalized = value.trim().toLowerCase().replace(/\s+/g, '')
  return TAKEAWAY_SLUGS.has(normalized)
}

/** Captures /t/:n, /t/takeaway, or ?table=n / ?mode=takeaway into session. */
export function TableSessionSync() {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { setTableNumber, setTakeaway } = useTable()

  useEffect(() => {
    const slugMatch = location.pathname.match(/^\/t\/([^/]+)\/?$/i)
    const pathSlug = slugMatch?.[1] ?? ''
    const takeawayPath = isTakeawaySlug(pathSlug)
    const pathMatch = location.pathname.match(/^\/t\/(\d+)\/?$/)
    const fromPath = pathMatch ? parseTable(pathMatch[1]) : null
    const fromQuery = parseTable(searchParams.get('table'))
    const modeQuery = (searchParams.get('mode') || '').toLowerCase()

    if (takeawayPath || isTakeawaySlug(modeQuery)) {
      setTakeaway()
      navigate('/', { replace: true })
      return
    }

    const next = fromPath ?? fromQuery
    if (next == null) return

    setTableNumber(next)

    if (fromPath != null) {
      navigate('/', { replace: true })
      return
    }

    if (fromQuery != null && searchParams.has('table')) {
      const cleaned = new URLSearchParams(searchParams)
      cleaned.delete('table')
      const search = cleaned.toString()
      navigate(
        {
          pathname: location.pathname === '/' ? '/' : location.pathname,
          search: search ? `?${search}` : '',
        },
        { replace: true }
      )
    }
  }, [location.pathname, searchParams, setTableNumber, setTakeaway, navigate])

  return null
}
