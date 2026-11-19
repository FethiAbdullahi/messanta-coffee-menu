import { useState, useEffect, useCallback } from 'react'

const STORAGE_KEY = 'messanta_orders_unlocked'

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
    } catch {
      /* ignore */
    }
    setUnlocked(true)
    return { success: true }
  }, [])

  const signOut = useCallback(() => {
    try {
      localStorage.removeItem(STORAGE_KEY)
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
