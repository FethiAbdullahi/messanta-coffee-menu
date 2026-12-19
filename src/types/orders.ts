export type OrderStatus =
  | 'pending_payment'
  | 'payment_failed'
  | 'paid'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'completed'
  | 'cancelled'

export interface Order {
  id: string
  order_number: number
  tx_ref: string
  status: OrderStatus
  subtotal: number
  total: number
  tip_amount?: number
  waiter_name?: string | null
  currency: string
  chapa_ref: string | null
  paid_at: string | null
  notes: string | null
  table_number: number | null
  order_type: 'dine_in' | 'takeaway'
  customer_name: string | null
  customer_phone: string | null
  customer_email: string | null
  payment_provider: string | null
  payment_channel: string | null
  payment_reference: string | null
  payment_failed_at: string | null
  accepted_at: string | null
  preparing_at: string | null
  ready_at: string | null
  completed_at: string | null
  cancelled_at: string | null
  payment_webhook_at: string | null
  payment_verified_at: string | null
  station_progress?: Partial<
    Record<'kitchen' | 'barista' | 'juice', 'accepted' | 'preparing' | 'ready' | 'completed'>
  >
  payment_payload?: Record<string, unknown> | null
  finance_snapshot?: Record<string, unknown> | null
  created_at: string
  updated_at: string
}

export interface OrderItem {
  id: string
  order_id: string
  product_id: string | null
  product_name: string
  quantity: number
  unit_price: number
  line_total: number
  created_at: string
}

export interface OrderWithItems extends Order {
  items: OrderItem[]
}

export interface CartItem {
  productId: string
  name: string
  price: number
  quantity: number
  imageUrl?: string | null
}
