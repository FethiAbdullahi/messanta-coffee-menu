import { createClient, SupabaseClient } from '@supabase/supabase-js'

let admin: SupabaseClient | null = null

/** Server-only Supabase client (service role). Never expose to the browser. */
export function getSupabaseAdmin(): SupabaseClient {
  if (admin) return admin

  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY for payment API')
  }

  admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return admin
}
