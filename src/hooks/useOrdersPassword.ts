import { useState, useEffect, useCallback } from 'react'

const STORAGE_KEY = 'messanta_orders_unlocked'
const PASSWORD_KEY = 'messanta_orders_desk_pw'

/** Desk password for /api/orders/advance (session, else configured env). */
export function getOrdersDeskPassword(): string {
  try {
    const stored = sessionStorage.getItem(PASSWORD_KEY)
    if (stored) return stored
  } catch {
    /* ignore */
  }
  return String(import.meta.env.VITE_ORDERS_PASSWORD || '').trim()
}

/**
 * Simple password gate for the order desk (UI only — same pattern as admin gate).
 * Password lives in VITE_ORDERS_PASSWORD (quote if it contains #).
 */
export function useOrdersPassword() {
  const [unlocked, setUnlocked] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    try {
      setUnlocked(localStorage.getItem(STORAGE_KEY) === '1')
    } catch {
      setUnlocked(false)
    } finally {
      setLoading(false)
    }
  }, [])

  const signInWithPassword = useCallback(async (password: string) => {
    const expected = String(import.meta.env.VITE_ORDERS_PASSWORD || '').trim()
    const entered = password.trim()

    if (!expected) {
      return { success: false, error: 'Orders password is not configured in .env (VITE_ORDERS_PASSWORD)' }
    }
    if (entered !== expected) {
      return { success: false, error: 'Incorrect password' }
    }

    try {
      localStorage.setItem(STORAGE_KEY, '1')
      sessionStorage.setItem(PASSWORD_KEY, entered)
    } catch {
      /* ignore */
    }
    setUnlocked(true)
    return { success: true }
  }, [])

  const signOut = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
      sessionStorage.removeItem(PASSWORD_KEY)
    } catch {
      /* ignore */
    }
    setUnlocked(false)
  }, [])

  return {
    isAuthenticated: unlocked,
    loading,
    signInWithPassword,
    signOut,
  }
}
