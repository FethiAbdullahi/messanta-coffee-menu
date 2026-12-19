-- Each prep station keeps its own place in line.
-- Cashier Accept still marks the order accepted.
-- Barista, juice, and kitchen then move independently.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS station_progress JSONB NOT NULL DEFAULT '{}'::jsonb;
