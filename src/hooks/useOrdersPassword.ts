import { useState, useEffect, useCallback } from 'react'
import type { StationId } from '../lib/orderStations'
import { staffSupabase } from '../lib/supabase'

/** Bump to force every station tablet to ask for its password again. */
const LOCK_VERSION = '3'
const VERSION_KEY = 'messanta_orders_lock_version'

const unlockedKey = (station: StationId) => `messanta_orders_unlocked_${station}`

/**
 * Login names for the station accounts. The password is not in the website.
 * Supabase Auth checks it, and the account is limited to that one station.
 */
export const STATION_EMAIL: Record<StationId, string> = {
  cashier: 'cashier@staff.messanta.local',
  kitchen: 'kitchen@staff.messanta.local',
  barista: 'barista@staff.messanta.local',
  juice: 'juice@staff.messanta.local',
}

function clearAllStationUnlocks() {
  const stations: StationId[] = ['cashier', 'kitchen', 'barista', 'juice']
  for (const station of stations) {
    localStorage.removeItem(unlockedKey(station))
  }
  localStorage.removeItem('messanta_orders_unlocked')
  sessionStorage.removeItem('messanta_orders_desk_pw')
}

function stationFromSession(session: { user?: { app_metadata?: Record<string, unknown> } } | null): StationId | null {
  const claim = session?.user?.app_metadata?.staff_station
  if (claim === 'cashier' || claim === 'kitchen' || claim === 'barista' || claim === 'juice') {
    return claim
  }
  return null
}

/**
 * Per-station password gate. Unlocking kitchen does not unlock barista.
 * The password is checked by Supabase Auth and is not stored in the app.
 */
export function useOrdersPassword(station: StationId) {
  const [unlocked, setUnlocked] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const restore = async () => {
      try {
        if (localStorage.getItem(VERSION_KEY) !== LOCK_VERSION) {
          clearAllStationUnlocks()
          localStorage.setItem(VERSION_KEY, LOCK_VERSION)
          await staffSupabase.auth.signOut().catch(() => {})
        }
        const { data: { session } } = await staffSupabase.auth.getSession()
        if (cancelled) return
        const signedIn = stationFromSession(session) === station
        if (signedIn) localStorage.setItem(unlockedKey(station), '1')
        else localStorage.removeItem(unlockedKey(station))
        setUnlocked(signedIn)
      } catch {
        if (!cancelled) setUnlocked(false)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [station])

  const signInWithPassword = useCallback(
    async (password: string) => {
      const entered = password.trim()
      if (!entered) {
        return { success: false, error: 'Incorrect password for this station' }
      }

      const { data, error } = await staffSupabase.auth.signInWithPassword({
        email: STATION_EMAIL[station],
        password: entered,
      })

      if (error || !data.session) {
        return { success: false, error: 'Incorrect password for this station' }
      }

      if (stationFromSession(data.session) !== station) {
        await staffSupabase.auth.signOut().catch(() => {})
        return { success: false, error: 'Incorrect password for this station' }
      }

      try {
        localStorage.setItem(unlockedKey(station), '1')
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
    } catch {
      /* ignore */
    }
    setUnlocked(false)
    void staffSupabase.auth.signOut().catch(() => {})
  }, [station])

  return {
    isAuthenticated: unlocked,
    loading,
    signInWithPassword,
    signOut,
  }
}
