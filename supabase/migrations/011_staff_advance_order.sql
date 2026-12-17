-- Allow the password-gated order desk (anon key) to advance kitchen statuses.
-- Direct UPDATE is restricted to authenticated staff; this RPC is the safe path.

CREATE OR REPLACE FUNCTION public.staff_advance_order_status(
  p_order_id uuid,
  p_new_status text
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders;
  v_next public.order_status;
BEGIN
  BEGIN
    v_next := p_new_status::public.order_status;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'invalid_status:%', p_new_status;
  END;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF NOT (
    (v_order.status = 'paid' AND v_next = 'accepted')
    OR (v_order.status = 'accepted' AND v_next = 'preparing')
    OR (v_order.status = 'preparing' AND v_next = 'ready')
    OR (v_order.status = 'ready' AND v_next = 'completed')
  ) THEN
    RAISE EXCEPTION 'invalid_status_transition:%->%', v_order.status, v_next;
  END IF;

  UPDATE public.orders
  SET status = v_next, updated_at = NOW()
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  RETURN v_order;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_advance_order_status(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.staff_advance_order_status(uuid, text) TO anon, authenticated;
