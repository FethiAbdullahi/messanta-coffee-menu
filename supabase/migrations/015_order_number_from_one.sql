-- Order numbers start at 1. There is no order 0.
-- Empty table → next order is 1. After that they count 2, 3, 4…
-- Deleting every order resets the next number to 1.

CREATE OR REPLACE FUNCTION public.assign_order_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(814203);
  SELECT COALESCE(MAX(order_number), 0) + 1
  INTO NEW.order_number
  FROM public.orders;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.orders WHERE order_number = 0) THEN
    UPDATE public.orders SET order_number = order_number + 1;
  END IF;
END $$;
