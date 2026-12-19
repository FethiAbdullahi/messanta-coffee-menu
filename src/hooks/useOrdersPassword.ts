import { useState, useEffect, useCallback } from 'react'
import type { StationId } from '../lib/orderStations'

/** Bump to force every station tablet to ask for its password again. */
const LOCK_VERSION = '2'
const VERSION_KEY = 'messanta_orders_lock_version'

const unlockedKey = (station: StationId) => `messanta_orders_unlocked_${station}`
const passwordKey = (station: StationId) => `messanta_orders_desk_pw_${station}`

function clearAllStationUnlocks() {
  const stations: StationId[] = ['cashier', 'kitchen', 'barista', 'juice']
  for (const station of stations) {
    localStorage.removeItem(unlockedKey(station))
    sessionStorage.removeItem(passwordKey(station))
  }
  localStorage.removeItem('messanta_orders_unlocked')
  sessionStorage.removeItem('messanta_orders_desk_pw')
}

function stripQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '')
}

/**
 * Station passwords. The old shared VITE_ORDERS_PASSWORD must not override these —
 * production still has that value baked in as MesantaOrder#2026.
 * Both Messanta and the earlier Mesanta spelling are accepted, with or without #.
 */
const STATION_PASSWORDS: Record<StationId, string[]> = {
  cashier: ['MessantaCashier#2026', 'MesantaCashier#2026', 'MessantaCashier2026'],
  kitchen: ['MessantaKitchen#2026', 'MesantaKitchen#2026', 'MessantaKitchen2026'],
  barista: ['MessantaBarista#2026', 'MesantaBarista#2026', 'MessantaBarista2026'],
  juice: ['MessantaJuice#2026', 'MesantaJuice#2026', 'MessantaJuice2026'],
}

function normalizePassword(value: string): string {
  return stripQuotes(value).replace(/\s+/g, '').toLowerCase()
}

/** Canonical password for a station (also used as the API fallback). */
export function getStationPasswordExpected(station: StationId): string {
  return STATION_PASSWORDS[station][0]
}

export function stationPasswordMatches(station: StationId, entered: string): boolean {
  const typed = normalizePassword(entered)
  if (!typed) return false
  return STATION_PASSWORDS[station].some((password) => normalizePassword(password) === typed)
}

/** Session password for the currently unlocked station (API fallback). */
export function getOrdersDeskPassword(station?: StationId): string {
  const stations: StationId[] = station
    ? [station]
    : ['cashier', 'kitchen', 'barista', 'juice']
  for (const s of stations) {
    try {
      const stored = sessionStorage.getItem(passwordKey(s))
      if (stored) return stored
    } catch {
      /* ignore */
    }
  }
  return station ? getStationPasswordExpected(station) : ''
}

/**
 * Per-station password gate — unlocking kitchen does not unlock barista, etc.
 */
export function useOrdersPassword(station: StationId) {
  const [unlocked, setUnlocked] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    try {
      if (localStorage.getItem(VERSION_KEY) !== LOCK_VERSION) {
        clearAllStationUnlocks()
        localStorage.setItem(VERSION_KEY, LOCK_VERSION)
      }
      setUnlocked(localStorage.getItem(unlockedKey(station)) === '1')
    } catch {
      setUnlocked(false)
    } finally {
      setLoading(false)
    }
  }, [station])

  const signInWithPassword = useCallback(
    async (password: string) => {
      const entered = stripQuotes(password)

      if (!stationPasswordMatches(station, entered)) {
        return { success: false, error: 'Incorrect password for this station' }
      }

      try {
        localStorage.setItem(unlockedKey(station), '1')
        sessionStorage.setItem(passwordKey(station), entered)
      } catch {
        /* ignore */
      }
      setUnlocked(true)
      return { success: true }
    },
    [station]
  )

  const signOut = useCallback(() => {
    try {
      localStorage.removeItem(unlockedKey(station))
      sessionStorage.removeItem(passwordKey(station))
    } catch {
      /* ignore */
    }
    setUnlocked(false)
  }, [station])

  return {
    isAuthenticated: unlocked,
    loading,
    signInWithPassword,
    signOut,
  }
}
