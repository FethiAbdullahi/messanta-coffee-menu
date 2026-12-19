-- Waiter tips charged with the order (Chapa total = items + tip).

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS waiter_name TEXT,
  ADD COLUMN IF NOT EXISTS tip_amount NUMERIC(10, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_tip_amount_nonnegative;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_tip_amount_nonnegative CHECK (tip_amount >= 0);
