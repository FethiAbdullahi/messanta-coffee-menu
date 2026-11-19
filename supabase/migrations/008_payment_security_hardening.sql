-- Migration: Payment security hardening (run before live Chapa keys)
-- 1) Revoke public simulate (anon could fake paid orders)
-- 2) confirm_order_payment requires matching Chapa amount/currency
-- 3) Staff can only move kitchen statuses (not pending → paid)
-- 4) Order items only attach to pending_payment orders

-- ---------------------------------------------------------------------------
-- Drop old confirm signature; recreate with amount/currency checks
-- ---------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB);

CREATE OR REPLACE FUNCTION public.confirm_order_payment(
  p_tx_ref TEXT,
  p_chapa_ref TEXT DEFAULT NULL,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_channel TEXT DEFAULT NULL,
  p_payload JSONB DEFAULT NULL,
  p_amount NUMERIC DEFAULT NULL,
  p_currency TEXT DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_items JSONB;
  v_currency TEXT;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE tx_ref = p_tx_ref
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  -- Already paid / in kitchen — idempotent success
  IF v_order.status IN ('paid', 'accepted', 'preparing', 'ready', 'completed') THEN
    RETURN v_order;
  END IF;

  IF v_order.status NOT IN ('pending_payment', 'payment_failed') THEN
    RAISE EXCEPTION 'order_not_payable:%', v_order.status;
  END IF;

  -- Defense-in-depth: Chapa-verified amount/currency must match the order
  IF p_amount IS NULL THEN
    RAISE EXCEPTION 'amount_required';
  END IF;

  IF abs(v_order.total - p_amount) > 0.009 THEN
    RAISE EXCEPTION 'amount_mismatch:order=% paid=%', v_order.total, p_amount;
  END IF;

  v_currency := upper(coalesce(nullif(trim(p_currency), ''), 'ETB'));
  IF upper(coalesce(v_order.currency, 'ETB')) <> v_currency THEN
    RAISE EXCEPTION 'currency_mismatch:order=% paid=%', v_order.currency, v_currency;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'product_id', oi.product_id,
      'product_name', oi.product_name,
      'quantity', oi.quantity,
      'unit_price', oi.unit_price,
      'line_total', oi.line_total
    ) ORDER BY oi.created_at
  ), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  WHERE oi.order_id = v_order.id;

  UPDATE public.orders
  SET
    status = 'paid',
    paid_at = COALESCE(paid_at, NOW()),
    payment_verified_at = NOW(),
    payment_webhook_at = NOW(),
    chapa_ref = COALESCE(p_chapa_ref, chapa_ref),
    payment_reference = COALESCE(p_payment_reference, payment_reference),
    payment_channel = COALESCE(p_payment_channel, payment_channel),
    payment_provider = COALESCE(payment_provider, 'chapa'),
    payment_payload = COALESCE(p_payload, payment_payload),
    finance_snapshot = jsonb_build_object(
      'order_id', id,
      'order_number', order_number,
      'tx_ref', tx_ref,
      'table_number', table_number,
      'order_type', order_type,
      'currency', currency,
      'subtotal', subtotal,
      'total', total,
      'verified_amount', p_amount,
      'verified_currency', v_currency,
      'customer_name', customer_name,
      'customer_phone', customer_phone,
      'customer_email', customer_email,
      'paid_at', COALESCE(paid_at, NOW()),
      'items', v_items
    ),
    updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- Simulate: service_role only (never anon / public browsers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.simulate_order_payment(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  PERFORM public.confirm_order_payment(
    v_order.tx_ref,
    'dev-sim-' || extract(epoch FROM now())::text,
    'dev-sim',
    'simulate',
    jsonb_build_object('simulated', true, 'at', NOW()),
    v_order.total,
    coalesce(v_order.currency, 'ETB')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.simulate_order_payment(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.simulate_order_payment(uuid) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.simulate_order_payment(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Staff kitchen transitions only (cannot fake paid)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.orders_enforce_status_transitions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  jwt_role TEXT := coalesce(
    auth.role(),
    current_setting('request.jwt.claim.role', true),
    ''
  );
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  -- Payment confirmation RPCs run as DB owner / service_role — allow paid transitions
  IF jwt_role = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR session_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  -- Staff kitchen pipeline only (never pending_payment → paid)
  IF (OLD.status = 'paid' AND NEW.status = 'accepted')
     OR (OLD.status = 'accepted' AND NEW.status = 'preparing')
     OR (OLD.status = 'preparing' AND NEW.status = 'ready')
     OR (OLD.status = 'ready' AND NEW.status = 'completed') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid_status_transition:%->%', OLD.status, NEW.status;
END;
$$;

DROP TRIGGER IF EXISTS orders_enforce_status_transitions ON public.orders;
CREATE TRIGGER orders_enforce_status_transitions
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.orders_enforce_status_transitions();

-- ---------------------------------------------------------------------------
-- Order items: only attach lines while order is awaiting payment
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Anyone can insert order items" ON public.order_items;
CREATE POLICY "Anyone can insert order items for pending orders" ON public.order_items
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_id
        AND o.status = 'pending_payment'
    )
  );
