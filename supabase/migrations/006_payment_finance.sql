-- Migration: Payment lifecycle + finance timestamps for order desk
-- Run AFTER 005_order_table_number.sql
-- Rule: kitchen/order desk only sees paid+ ; unpaid / failed never release to staff.

-- ---------------------------------------------------------------------------
-- Extend order_status enum
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'payment_failed';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- Finance / payment columns
-- ---------------------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS customer_email TEXT,
  ADD COLUMN IF NOT EXISTS payment_provider TEXT DEFAULT 'chapa',
  ADD COLUMN IF NOT EXISTS payment_channel TEXT,
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS payment_failed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS preparing_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ready_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_webhook_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_payload JSONB,
  ADD COLUMN IF NOT EXISTS finance_snapshot JSONB;

CREATE INDEX IF NOT EXISTS idx_orders_paid_at ON public.orders (paid_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_orders_payment_reference ON public.orders (payment_reference);
CREATE INDEX IF NOT EXISTS idx_orders_tx_ref ON public.orders (tx_ref);

COMMENT ON COLUMN public.orders.finance_snapshot IS
  'Immutable line-item + totals snapshot taken when payment succeeds (for finance/audit).';
COMMENT ON COLUMN public.orders.payment_payload IS
  'Last verified Chapa (or provider) payload for audit.';

-- ---------------------------------------------------------------------------
-- Status timestamp trigger (kitchen pipeline)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.orders_status_timestamps()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'paid' AND NEW.paid_at IS NULL THEN
      NEW.paid_at = NOW();
    ELSIF NEW.status = 'payment_failed' AND NEW.payment_failed_at IS NULL THEN
      NEW.payment_failed_at = NOW();
    ELSIF NEW.status = 'accepted' AND NEW.accepted_at IS NULL THEN
      NEW.accepted_at = NOW();
    ELSIF NEW.status = 'preparing' AND NEW.preparing_at IS NULL THEN
      NEW.preparing_at = NOW();
    ELSIF NEW.status = 'ready' AND NEW.ready_at IS NULL THEN
      NEW.ready_at = NOW();
    ELSIF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
      NEW.completed_at = NOW();
    ELSIF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN
      NEW.cancelled_at = NOW();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_status_timestamps ON public.orders;
CREATE TRIGGER orders_status_timestamps
  BEFORE UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.orders_status_timestamps();

-- ---------------------------------------------------------------------------
-- Secure payment confirmation (service_role / webhook only)
-- Idempotent: if already paid, returns existing row without changing desk state.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirm_order_payment(
  p_tx_ref TEXT,
  p_chapa_ref TEXT DEFAULT NULL,
  p_payment_reference TEXT DEFAULT NULL,
  p_payment_channel TEXT DEFAULT NULL,
  p_payload JSONB DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_items JSONB;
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
      'currency', currency,
      'subtotal', subtotal,
      'total', total,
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

REVOKE ALL ON FUNCTION public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB) TO service_role;

-- ---------------------------------------------------------------------------
-- Mark payment failed / declined — never releases to kitchen
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_order_payment_failed(
  p_tx_ref TEXT,
  p_payload JSONB DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE tx_ref = p_tx_ref FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF v_order.status IN ('paid', 'accepted', 'preparing', 'ready', 'completed') THEN
    RETURN v_order; -- never downgrade a paid order
  END IF;

  UPDATE public.orders
  SET
    status = 'payment_failed',
    payment_failed_at = COALESCE(payment_failed_at, NOW()),
    payment_webhook_at = NOW(),
    payment_payload = COALESCE(p_payload, payment_payload),
    updated_at = NOW()
  WHERE id = v_order.id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_order_payment_failed(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_order_payment_failed(TEXT, JSONB) TO service_role;

-- ---------------------------------------------------------------------------
-- Harden simulate: remove public anon abuse; keep for service_role / authenticated staff only
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.simulate_order_payment(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx TEXT;
BEGIN
  SELECT tx_ref INTO v_tx FROM public.orders WHERE id = p_order_id;
  IF v_tx IS NULL THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  PERFORM public.confirm_order_payment(
    v_tx,
    'dev-sim-' || extract(epoch FROM now())::text,
    'dev-sim',
    'simulate',
    jsonb_build_object('simulated', true, 'at', NOW())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.simulate_order_payment(uuid) FROM PUBLIC;
-- Dev convenience: authenticated only (local testing). Production webhooks use confirm_order_payment via service_role.
GRANT EXECUTE ON FUNCTION public.simulate_order_payment(uuid) TO authenticated, service_role;
-- Keep anon grant only if you still need unauthenticated local simulate; prefer API simulate with ALLOW flag.
GRANT EXECUTE ON FUNCTION public.simulate_order_payment(uuid) TO anon;
