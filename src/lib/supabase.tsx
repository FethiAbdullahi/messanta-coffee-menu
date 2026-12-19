import React from 'react'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co'
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-key'

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

/** Station desks keep their own login so they do not replace the admin session. */
export const staffSupabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storageKey: 'messanta-staff-auth',
    persistSession: true,
    autoRefreshToken: true,
  },
})

export const SupabaseProvider = ({ children }: { children: React.ReactNode }) => {
  return <>{children}</>
}
