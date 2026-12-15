import { DEFAULT_TABLE_QR_COUNT, MAX_TABLE, MIN_TABLE, parseTable } from '../context/TableContext'

const STORAGE_KEY = 'messanta_table_qr_list'

export function defaultTableQrList(): number[] {
  return Array.from({ length: DEFAULT_TABLE_QR_COUNT }, (_, i) => i + 1)
}

function normalize(list: unknown): number[] {
  if (!Array.isArray(list)) return defaultTableQrList()
  const nums = [
    ...new Set(
      list
        .map((v) => parseTable(v))
        .filter((n): n is number => n != null && n >= MIN_TABLE && n <= MAX_TABLE)
    ),
  ].sort((a, b) => a - b)
  return nums
}

export function loadTableQrList(): number[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaultTableQrList()
    const nums = normalize(JSON.parse(raw))
    return nums.length > 0 ? nums : defaultTableQrList()
  } catch {
    return defaultTableQrList()
  }
}

export function saveTableQrList(tables: number[]): number[] {
  const next = normalize(tables)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* ignore */
  }
  return next
}

export function addTableQr(table: number): number[] {
  const n = parseTable(table)
  if (n == null) return loadTableQrList()
  const current = loadTableQrList()
  if (current.includes(n)) return current
  return saveTableQrList([...current, n])
}

export function removeTableQr(table: number): number[] {
  const current = loadTableQrList()
  return saveTableQrList(current.filter((n) => n !== table))
}
