-- Order type: dine-in (table QR) vs takeaway (cashier QR)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_type TEXT NOT NULL DEFAULT 'dine_in'
  CHECK (order_type IN ('dine_in', 'takeaway'));

CREATE INDEX IF NOT EXISTS idx_orders_order_type ON public.orders (order_type);

COMMENT ON COLUMN public.orders.order_type IS
  'dine_in = table QR; takeaway = front-desk cashier QR';
