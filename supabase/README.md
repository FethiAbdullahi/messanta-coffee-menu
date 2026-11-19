# Supabase Setup Instructions

## 1. Run Database Migrations

Go to your Supabase Dashboard → **SQL Editor** and run these files **in order**:

1. **`migrations/000_core_menu_schema.sql`** — Creates `categories`, `products`, `admin_allowlist`, `is_super_admin()`, and row-level security so only super admins can change menu data. Seeds `abdullahi.feti23@gmail.com` as the first super admin.
2. **`migrations/001_add_discounts_specials.sql`** — Creates `daily_discounts` and `daily_specials` (writes restricted to super admins).
3. **`migrations/002_storage_bucket.sql`** — Creates the `product-images` storage bucket (uploads restricted to super admins).
4. **`migrations/003_orders.sql`** — Creates `orders`, `order_items`, `staff_allowlist`, staff portal RLS, and payment simulation for testing.
5. **`migrations/004_image_urls.sql`** — Adds `products.image_urls` for multi-angle carousels.
6. **`migrations/005_order_table_number.sql`** — Adds `orders.table_number` for QR-per-table ordering.
7. **`migrations/006_payment_finance.sql`** — Payment/finance fields, status timestamps, secure `confirm_order_payment` (kitchen only after paid).
8. **`migrations/007_order_type.sql`** — `dine_in` vs `takeaway` (cashier QR).
9. **`migrations/008_payment_security_hardening.sql`** — revoke public simulate, amount/currency match on confirm, staff status transitions, pending-only order items.
10. **`migrations/009_product_signature.sql`** — `products.is_signature` + `signature_order` for home Signature Drinks (manage in Admin → Signature).
11. **`migrations/010_shorten_menu_copy.sql`** — Short, natural category/product descriptions (feedback: little text, no AI marketing copy).
12. **`seed/001_seed_existing_menu.sql`** — Inserts existing Messanta menu + Food / Healthy Shakes categories (add-only, no deletes).

### Chapa Edge Functions (backend webhook)

Payment confirmation is **not** in the Vite app. Deploy functions under `supabase/functions/`:

```bash
chmod +x scripts/deploy-chapa-edge.sh
./scripts/deploy-chapa-edge.sh
```

Or see **`docs/chapa-supabase-webhook.md`** for the webhook URL, secret hash, and where to set Edge Function secrets.

Secrets live under **Project Settings → Edge Functions → Secrets** (`CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `PUBLIC_SITE_URL`).  
The webhook itself is the **function** `chapa-webhook` under **Edge Functions** (function list), not inside the secrets panel.

See the root **`README.md`** for env vars, admin login, and photo workflow.

### After new photos are in `menu-photos/`

1. Run `node scripts/process-menu-photos.mjs` (already done if agent processed them)
2. In SQL Editor run **`seed/002_seed_new_photos.sql`** — adds new items + multi-angle galleries
3. Restart `npm run dev` — images load from `/menu/*`

If you already ran older versions of `001` or `002` (when any logged-in user could write), run the updated files again so policies are replaced.

## 2. Super Admin Account

1. Go to **Authentication** → **Providers** and ensure **Email** is enabled.
2. Go to **Authentication** → **Users** → **Add user**.
3. Create a user with email **`abdullahi.feti23@gmail.com`** and a strong password (or use **Invite** and accept the invite with that address).

Only emails listed in **`admin_allowlist`** can insert/update/delete categories, products, discounts, specials, and storage objects for product images. The migration seeds that table with `abdullahi.feti23@gmail.com`.

### Adding More Admins Later

In the SQL Editor (as a privileged user):

```sql
INSERT INTO public.admin_allowlist (email)
VALUES ('other.admin@example.com')
ON CONFLICT (email) DO NOTHING;
```

Then create or invite that user under **Authentication** → **Users** with the same email.

## 3. Environment Variables

In your project `.env`:

```
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

## 4. Admin Dashboard

After setup, open:

```
http://localhost:5173/admin
```

Sign in with the super admin email and password. Populate **Categories** first, then **Products** (each product needs a `category_id` from your categories).

## 5. Order Desk (Staff Portal)

After running migration `003_orders.sql`, open:

```
http://localhost:5173/orders
```

Sign in with a staff email from **`staff_allowlist`** (default seed: `abdullahi.feti23@gmail.com`). Paid orders appear in real time across four columns: New → Accepted → Preparing → Ready.

## 6. Create Storage Bucket Manually (Optional)

If the storage migration fails:

1. Go to **Storage** → **New bucket** → name **`product-images`**, public bucket.
2. Add policies consistent with `002_storage_bucket.sql` (public read; writes only for `is_super_admin()`), or re-run `002` after `000`.
