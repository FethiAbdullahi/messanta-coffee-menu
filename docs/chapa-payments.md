# Chapa payments (Messanta)

## Golden rule

**The order desk / kitchen only receives an order after payment succeeds.**

| Payment result | Order status | On `/orders` desk? |
|----------------|--------------|--------------------|
| Guest builds cart | `pending_payment` | No |
| Chapa success (webhook verified) | `paid` → kitchen flow | **Yes** |
| Chapa declined / failed | `payment_failed` | No |
| Cancelled | `cancelled` | No |

Browser redirects alone never mark an order paid. The **Supabase Edge Function** webhook (or `chapa-verify` after return) calls Chapa’s verify API, then `confirm_order_payment`.

## Backend = Supabase (not the frontend)

Checkout initialize / verify / webhook live as Edge Functions under `supabase/functions/`.  
Full setup (URL + secret hash + deploy): **[chapa-supabase-webhook.md](./chapa-supabase-webhook.md)**

### Paste into Chapa Dashboard

| Field | Value |
|-------|--------|
| Webhook URL | `https://zzxafxlmafrbhnrluhti.supabase.co/functions/v1/chapa-webhook` |
| Secret hash | `6cae1fbe65160fd9ce5b7ad070d7f0cf38c97b0da4bfa5c6e669d00fa3fdb5cb` |

Store the same secret as `CHAPA_WEBHOOK_SECRET` in **Supabase → Edge Functions → Secrets** (not in the Vite frontend).

## SQL

Run in order if not already applied:

1. `003_orders.sql`
2. `005_order_table_number.sql`
3. `006_payment_finance.sql`
4. `007_order_type.sql`
5. **`008_payment_security_hardening.sql`** ← required before live money

Before live keys: **`docs/payment-security-checklist.md`**.

## Guest flow

1. Scan table QR (`/t/1`…`/t/15`) **or** front-desk takeaway QR (`/t/takeaway`)
2. Order + phone-only checkout (email is derived server-side for Chapa)
3. Chapa hosted pay → webhook confirms → desk shows paid order

Without a scanned QR, Pay shows: *Scan a QR code from that table, or if it is a takeaway order, please scan the QR code that is on the front desk.*

## Finance export

On `/orders`, use **Finance CSV** for line-level export for the finance team.
