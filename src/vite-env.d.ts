/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_ADMIN_PASSWORD: string
  readonly VITE_ADMIN_EMAIL: string
  readonly VITE_ORDERS_PASSWORD?: string
  readonly VITE_ORDERS_PASSWORD_CASHIER?: string
  readonly VITE_ORDERS_PASSWORD_KITCHEN?: string
  readonly VITE_ORDERS_PASSWORD_BARISTA?: string
  readonly VITE_ORDERS_PASSWORD_JUICE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
