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

/** Used when Vercel has no station env vars. Same values as local .env. */
const STATION_PASSWORD_FALLBACK: Record<StationId, string> = {
  cashier: 'MessantaCashier#2026',
  kitchen: 'MessantaKitchen#2026',
  barista: 'MessantaBarista#2026',
  juice: 'MessantaJuice#2026',
}

/** Env password for a station desk (quote in .env if it contains #). */
export function getStationPasswordExpected(station: StationId): string {
  const env = import.meta.env
  const byStation: Record<StationId, string | undefined> = {
    cashier: env.VITE_ORDERS_PASSWORD_CASHIER || env.VITE_ORDERS_PASSWORD,
    kitchen: env.VITE_ORDERS_PASSWORD_KITCHEN,
    barista: env.VITE_ORDERS_PASSWORD_BARISTA,
    juice: env.VITE_ORDERS_PASSWORD_JUICE,
  }
  return stripQuotes(String(byStation[station] || STATION_PASSWORD_FALLBACK[station]))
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
      const expected = getStationPasswordExpected(station)
      const entered = stripQuotes(password)

      if (!expected) {
        return {
          success: false,
          error: `Password not configured for ${station} (VITE_ORDERS_PASSWORD_${station.toUpperCase()})`,
        }
      }
      if (entered !== expected) {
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
