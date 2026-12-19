-- Order numbers follow the rows that exist.
-- Empty table → next order is 0. After that they count 1, 2, 3…
-- Deleting every order resets the next number to 0.

CREATE OR REPLACE FUNCTION public.assign_order_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(814203);
  SELECT COALESCE(MAX(order_number), -1) + 1
  INTO NEW.order_number
  FROM public.orders;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_assign_number ON public.orders;
CREATE TRIGGER orders_assign_number
  BEFORE INSERT ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.assign_order_number();

ALTER TABLE public.orders ALTER COLUMN order_number DROP DEFAULT;
