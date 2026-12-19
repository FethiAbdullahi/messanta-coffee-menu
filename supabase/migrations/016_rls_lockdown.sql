-- Customer orders are no longer readable by the public menu key.
-- Guests place an order and can open that one receipt by its id.
-- Cashier, kitchen, barista, and juice must sign in. Prep stations do not receive
-- customer contact details, tips, or payment records.

CREATE OR REPLACE FUNCTION public.staff_station()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.jwt() -> 'app_metadata' ->> 'staff_station' IN ('cashier', 'kitchen', 'barista', 'juice')
      THEN auth.jwt() -> 'app_metadata' ->> 'staff_station'
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR public.staff_station() IS NOT NULL
    OR EXISTS (
      SELECT 1
      FROM public.staff_allowlist s
      WHERE lower(s.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    );
$$;

REVOKE ALL ON FUNCTION public.staff_station() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_station() TO authenticated;

CREATE OR REPLACE FUNCTION public.item_station(p_name text, p_category text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  cat text := coalesce(p_category, '');
  nm text := coalesce(p_name, '');
BEGIN
  IF cat <> '' THEN
    IF cat ~* '(cake|pastr|smoothie|juice|mojito|lemonade|healthy[[:space:]]*shake|shake)'
       AND cat !~* 'hot[[:space:]]*drink|cold[[:space:]]*drink' THEN
      RETURN 'juice';
    END IF;
    IF cat ~* 'hot[[:space:]]*drink|cold[[:space:]]*drink' THEN
      RETURN 'barista';
    END IF;
    IF cat ~* '^(food)$|sandwich|brunch|breakfast|burger|toast|salad|bowl|plate'
       AND cat !~* '(cake|pastr|smoothie|juice|mojito|lemonade|shake)' THEN
      RETURN 'kitchen';
    END IF;
  END IF;

  IF nm ~* '(cake|pastr|cheesecake|opera|brownie|cookie|croissant|muffin|smoothie|juice|mojito|lemonade|shake|falooda|lassi)' THEN
    RETURN 'juice';
  END IF;
  IF nm ~* '(latte|espresso|macchiato|cappuccino|americano|mocha|coffee|tea|iced[[:space:]]*coffee|frappe|affogato|cortado|flat white|matcha)' THEN
    RETURN 'barista';
  END IF;
  IF nm ~* '(sandwich|burger|toast|salad|bowl|falafel|ful|egg|omelette|omelet|breakfast|plate|wrap|panini)' THEN
    RETURN 'kitchen';
  END IF;
  RETURN 'kitchen';
END;
$$;

REVOKE ALL ON FUNCTION public.item_station(text, text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.customer_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_items jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', oi.id,
      'order_id', oi.order_id,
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

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'subtotal', v_order.subtotal,
    'total', v_order.total,
    'tip_amount', v_order.tip_amount,
    'waiter_name', v_order.waiter_name,
    'currency', v_order.currency,
    'table_number', v_order.table_number,
    'order_type', v_order.order_type,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'customer_email', v_order.customer_email,
    'tx_ref', v_order.tx_ref,
    'payment_reference', v_order.payment_reference,
    'paid_at', v_order.paid_at,
    'created_at', v_order.created_at,
    'notes', v_order.notes,
    'items', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.customer_order(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_order(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.place_customer_order(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_product_id uuid;
  v_qty integer;
  v_price numeric;
  v_name text;
  v_subtotal numeric := 0;
  v_tip numeric;
  v_order_id uuid;
  v_type text;
  v_table integer;
  v_waiter text;
  v_count integer := 0;
  v_lines jsonb := '[]'::jsonb;
BEGIN
  IF p_payload IS NULL OR jsonb_typeof(p_payload -> 'items') <> 'array' THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  v_type := CASE WHEN p_payload ->> 'order_type' = 'takeaway' THEN 'takeaway' ELSE 'dine_in' END;
  IF v_type = 'dine_in' THEN
    v_table := NULLIF(p_payload ->> 'table_number', '')::integer;
    IF v_table IS NULL OR v_table < 1 OR v_table > 99 THEN
      RAISE EXCEPTION 'NO_SERVICE_CONTEXT';
    END IF;
  ELSE
    v_table := NULL;
  END IF;

  v_tip := round(GREATEST(COALESCE((p_payload ->> 'tip_amount')::numeric, 0), 0), 2);
  IF v_tip > 100000 THEN
    RAISE EXCEPTION 'Tip is too large';
  END IF;
  v_waiter := NULLIF(left(trim(COALESCE(p_payload ->> 'waiter_name', '')), 80), '');
  IF v_tip > 0 AND v_waiter IS NULL THEN
    RAISE EXCEPTION 'Waiter name is required when a tip is added';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_payload -> 'items')
  LOOP
    v_count := v_count + 1;
    IF v_count > 40 THEN
      RAISE EXCEPTION 'Too many items';
    END IF;
    BEGIN
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_qty := (v_item ->> 'quantity')::integer;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Invalid item';
    END;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 30 THEN
      RAISE EXCEPTION 'Invalid quantity';
    END IF;

    SELECT
      p.name,
      round(GREATEST(
        CASE
          WHEN d.discount_percentage IS NOT NULL THEN p.price * (1 - d.discount_percentage / 100)
          WHEN d.discount_amount IS NOT NULL THEN p.price - d.discount_amount
          ELSE p.price
        END,
        0
      ), 2)
    INTO v_name, v_price
    FROM public.products p
    LEFT JOIN LATERAL (
      SELECT discount_percentage, discount_amount
      FROM public.daily_discounts
      WHERE product_id = p.id
        AND COALESCE(is_active, false)
        AND start_date <= CURRENT_DATE
        AND end_date >= CURRENT_DATE
      ORDER BY created_at DESC
      LIMIT 1
    ) d ON true
    WHERE p.id = v_product_id;

    IF v_name IS NULL THEN
      RAISE EXCEPTION 'An item is no longer on the menu';
    END IF;

    v_subtotal := v_subtotal + round(v_price * v_qty, 2);
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'product_id', v_product_id,
      'product_name', v_name,
      'quantity', v_qty,
      'unit_price', v_price,
      'line_total', round(v_price * v_qty, 2)
    ));
  END LOOP;

  IF v_count = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  INSERT INTO public.orders (
    tx_ref, status, subtotal, total, currency, table_number, order_type,
    notes, customer_name, customer_phone, customer_email, waiter_name, tip_amount, payment_provider
  ) VALUES (
    'ms' || substr(md5(random()::text || clock_timestamp()::text), 1, 16),
    'pending_payment',
    v_subtotal,
    round(v_subtotal + v_tip, 2),
    'ETB',
    v_table,
    v_type,
    NULLIF(left(trim(COALESCE(p_payload ->> 'notes', '')), 500), ''),
    NULLIF(left(trim(COALESCE(p_payload ->> 'customer_name', '')), 120), ''),
    NULLIF(left(trim(COALESCE(p_payload ->> 'customer_phone', '')), 30), ''),
    NULLIF(left(trim(COALESCE(p_payload ->> 'customer_email', '')), 160), ''),
    v_waiter,
    v_tip,
    'chapa'
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (order_id, product_id, product_name, quantity, unit_price, line_total)
  SELECT
    v_order_id,
    (line ->> 'product_id')::uuid,
    line ->> 'product_name',
    (line ->> 'quantity')::integer,
    (line ->> 'unit_price')::numeric,
    (line ->> 'line_total')::numeric
  FROM jsonb_array_elements(v_lines) AS line;

  RETURN public.customer_order(v_order_id);
END;
$$;

REVOKE ALL ON FUNCTION public.place_customer_order(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_customer_order(jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.desk_orders()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_station text := public.staff_station();
  v_full boolean;
BEGIN
  v_full := public.is_super_admin() OR v_station = 'cashier';
  IF NOT v_full AND v_station IS NULL THEN
    RAISE EXCEPTION 'Sign in on this station is required';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(row_data ORDER BY created_at DESC)
    FROM (
      SELECT
        o.created_at,
        jsonb_build_object(
          'id', o.id,
          'order_number', o.order_number,
          'status', o.status,
          'subtotal', CASE WHEN v_full THEN o.subtotal ELSE 0 END,
          'total', CASE WHEN v_full THEN o.total ELSE 0 END,
          'tip_amount', CASE WHEN v_full THEN o.tip_amount ELSE 0 END,
          'waiter_name', CASE WHEN v_full THEN o.waiter_name ELSE NULL END,
          'notes', CASE WHEN v_full THEN o.notes ELSE NULL END,
          'currency', o.currency,
          'table_number', o.table_number,
          'order_type', o.order_type,
          'customer_name', CASE WHEN v_full THEN o.customer_name ELSE NULL END,
          'customer_phone', CASE WHEN v_full THEN o.customer_phone ELSE NULL END,
          'customer_email', CASE WHEN v_full THEN o.customer_email ELSE NULL END,
          'tx_ref', CASE WHEN v_full THEN o.tx_ref ELSE NULL END,
          'payment_reference', CASE WHEN v_full THEN o.payment_reference ELSE NULL END,
          'chapa_ref', CASE WHEN v_full THEN o.chapa_ref ELSE NULL END,
          'payment_channel', CASE WHEN v_full THEN o.payment_channel ELSE NULL END,
          'payment_provider', CASE WHEN v_full THEN o.payment_provider ELSE NULL END,
          'paid_at', o.paid_at,
          'created_at', o.created_at,
          'updated_at', o.updated_at,
          'payment_verified_at', o.payment_verified_at,
          'accepted_at', o.accepted_at,
          'preparing_at', o.preparing_at,
          'ready_at', o.ready_at,
          'completed_at', o.completed_at,
          'station_progress', o.station_progress,
          'items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'id', oi.id,
              'order_id', oi.order_id,
              'product_id', oi.product_id,
              'product_name', oi.product_name,
              'quantity', oi.quantity,
              'unit_price', CASE WHEN v_full THEN oi.unit_price ELSE 0 END,
              'line_total', CASE WHEN v_full THEN oi.line_total ELSE 0 END
            ) ORDER BY oi.created_at)
            FROM public.order_items oi
            LEFT JOIN public.products p ON p.id = oi.product_id
            LEFT JOIN public.categories c ON c.id = p.category_id
            WHERE oi.order_id = o.id
              AND (
                v_full
                OR public.item_station(oi.product_name, c.name) = v_station
              )
          ), '[]'::jsonb)
        ) AS row_data
      FROM public.orders o
      WHERE (
          o.status IN ('paid', 'accepted', 'preparing', 'ready')
          OR (o.status = 'completed' AND o.updated_at >= NOW() - interval '48 hours')
        )
        AND (
          v_full
          OR EXISTS (
            SELECT 1
            FROM public.order_items oi
            LEFT JOIN public.products p ON p.id = oi.product_id
            LEFT JOIN public.categories c ON c.id = p.category_id
            WHERE oi.order_id = o.id
              AND public.item_station(oi.product_name, c.name) = v_station
          )
        )
    ) listed
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.desk_orders() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.desk_orders() TO authenticated;

CREATE OR REPLACE FUNCTION public.cashier_sales(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_super_admin() OR public.staff_station() = 'cashier') THEN
    RAISE EXCEPTION 'Sign in on the cashier or admin desk is required';
  END IF;

  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'status', o.status,
      'subtotal', o.subtotal,
      'total', o.total,
      'tip_amount', o.tip_amount,
      'waiter_name', o.waiter_name,
      'notes', o.notes,
      'paid_at', o.paid_at,
      'created_at', o.created_at,
      'items', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'product_name', oi.product_name,
          'quantity', oi.quantity,
          'line_total', oi.line_total
        ))
        FROM public.order_items oi
        WHERE oi.order_id = o.id
      ), '[]'::jsonb)
    ) ORDER BY o.paid_at DESC)
    FROM public.orders o
    WHERE o.status IN ('paid', 'accepted', 'preparing', 'ready', 'completed')
      AND o.paid_at >= p_from
      AND o.paid_at <= p_to
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.cashier_sales(timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cashier_sales(timestamptz, timestamptz) TO authenticated;

DROP POLICY IF EXISTS "Anyone can read orders" ON public.orders;
DROP POLICY IF EXISTS "Anyone can insert pending orders" ON public.orders;
DROP POLICY IF EXISTS "Staff can update orders" ON public.orders;
DROP POLICY IF EXISTS "Anyone can read order items" ON public.order_items;
DROP POLICY IF EXISTS "Anyone can insert order items" ON public.order_items;
DROP POLICY IF EXISTS "Anyone can insert order items for pending orders" ON public.order_items;

REVOKE SELECT, INSERT, UPDATE, DELETE ON public.orders FROM anon, authenticated;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.order_items FROM anon, authenticated;

DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'REVOKE ALL ON FUNCTION public.simulate_order_payment(uuid) FROM PUBLIC, anon, authenticated',
    'REVOKE ALL ON FUNCTION public.confirm_order_payment(TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, TEXT) FROM PUBLIC, anon, authenticated',
    'REVOKE ALL ON FUNCTION public.staff_advance_order_status(uuid, text) FROM PUBLIC, anon, authenticated'
  ]
  LOOP
    BEGIN
      EXECUTE fn;
    EXCEPTION WHEN undefined_function THEN
      NULL;
    END;
  END LOOP;
END $$;
