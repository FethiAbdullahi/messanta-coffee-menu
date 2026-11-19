-- Migration: Table number on orders (QR-per-table ordering)
-- Run AFTER 003_orders.sql in Supabase SQL Editor.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS table_number INTEGER
  CHECK (table_number IS NULL OR (table_number >= 1 AND table_number <= 99));

CREATE INDEX IF NOT EXISTS idx_orders_table_number
  ON public.orders (table_number)
  WHERE table_number IS NOT NULL;

COMMENT ON COLUMN public.orders.table_number IS
  'Dining table (1–15) from QR scan; null for non-table / takeaway orders';
