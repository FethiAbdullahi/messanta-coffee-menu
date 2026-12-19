-- Every Messanta table has row-level security, and the public menu key
-- cannot read any table. Guests receive the menu catalog from public_menu().
-- Only a signed-in super admin, or the cashier for orders, can read a table.

ALTER TABLE public.admin_allowlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_allowlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_specials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.admin_allowlist FORCE ROW LEVEL SECURITY;
ALTER TABLE public.staff_allowlist FORCE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.daily_discounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.daily_specials FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access on categories" ON public.categories;
DROP POLICY IF EXISTS "Allow public read access on products" ON public.products;
DROP POLICY IF EXISTS "Allow public read access on daily_discounts" ON public.daily_discounts;
DROP POLICY IF EXISTS "Allow public read access on daily_specials" ON public.daily_specials;
DROP POLICY IF EXISTS "Anyone can read orders" ON public.orders;
DROP POLICY IF EXISTS "Anyone can read order items" ON public.order_items;
DROP POLICY IF EXISTS "Authorized read categories" ON public.categories;
DROP POLICY IF EXISTS "Authorized read products" ON public.products;
DROP POLICY IF EXISTS "Authorized read daily_discounts" ON public.daily_discounts;
DROP POLICY IF EXISTS "Authorized read daily_specials" ON public.daily_specials;
DROP POLICY IF EXISTS "Authorized read orders" ON public.orders;
DROP POLICY IF EXISTS "Authorized read order items" ON public.order_items;
DROP POLICY IF EXISTS "Authorized admin allowlist" ON public.admin_allowlist;
DROP POLICY IF EXISTS "Authorized staff allowlist" ON public.staff_allowlist;

CREATE POLICY "Authorized read categories" ON public.categories
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE POLICY "Authorized read products" ON public.products
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE POLICY "Authorized read daily_discounts" ON public.daily_discounts
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE POLICY "Authorized read daily_specials" ON public.daily_specials
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

CREATE POLICY "Authorized read orders" ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_super_admin() OR public.staff_station() = 'cashier');

CREATE POLICY "Authorized read order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_super_admin() OR public.staff_station() = 'cashier');

CREATE POLICY "Authorized admin allowlist" ON public.admin_allowlist
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE POLICY "Authorized staff allowlist" ON public.staff_allowlist
  FOR ALL TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

REVOKE ALL ON public.admin_allowlist FROM anon;
REVOKE ALL ON public.staff_allowlist FROM anon;
REVOKE ALL ON public.categories FROM anon;
REVOKE ALL ON public.products FROM anon;
REVOKE ALL ON public.daily_discounts FROM anon;
REVOKE ALL ON public.daily_specials FROM anon;
REVOKE ALL ON public.orders FROM anon;
REVOKE ALL ON public.order_items FROM anon;

CREATE OR REPLACE FUNCTION public.public_menu()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'categories', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'name', name,
        'description', description,
        'order', "order",
        'created_at', created_at,
        'updated_at', updated_at
      ) ORDER BY "order", name)
      FROM public.categories
    ), '[]'::jsonb),
    'products', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p.id,
        'name', p.name,
        'description', p.description,
        'price', p.price,
        'image_url', p.image_url,
        'image_urls', p.image_urls,
        'category_id', p.category_id,
        'category_name', c.name,
        'is_signature', p.is_signature,
        'signature_order', p.signature_order,
        'created_at', p.created_at,
        'updated_at', p.updated_at
      ) ORDER BY p.name)
      FROM public.products p
      LEFT JOIN public.categories c ON c.id = p.category_id
    ), '[]'::jsonb),
    'discounts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'product_id', product_id,
        'discount_percentage', discount_percentage,
        'discount_amount', discount_amount,
        'start_date', start_date,
        'end_date', end_date,
        'is_active', is_active,
        'created_at', created_at,
        'updated_at', updated_at
      ) ORDER BY created_at DESC)
      FROM public.daily_discounts
    ), '[]'::jsonb),
    'specials', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', id,
        'product_id', product_id,
        'special_label', special_label,
        'featured_date', featured_date,
        'is_active', is_active,
        'created_at', created_at,
        'updated_at', updated_at
      ) ORDER BY featured_date DESC)
      FROM public.daily_specials
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.public_menu() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_menu() TO anon, authenticated;
