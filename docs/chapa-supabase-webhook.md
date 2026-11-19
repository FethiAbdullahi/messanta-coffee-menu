# Chapa on Supabase (backend)

Payment confirmation is **backend-only** via Supabase Edge Functions.

## Webhook URL (Chapa Dashboard → Webhooks)

```
https://zzxafxlmafrbhnrluhti.supabase.co/functions/v1/chapa-webhook
```

## Webhook secret

1. Generate a strong secret (do **not** commit it):

```bash
openssl rand -hex 32
```

2. Paste the same value into:
   - **Chapa Dashboard** → Webhook secret hash
   - **Supabase** → Edge Functions → Secrets → `CHAPA_WEBHOOK_SECRET`

Also set:

| Secret | Purpose |
|--------|---------|
| `CHAPA_SECRET_KEY` | Live or test secret (`CHASECK_…`) |
| `PUBLIC_SITE_URL` | `https://your-production-domain` (no trailing slash) |

Never set `ALLOW_UNVERIFIED_CHAPA_WEBHOOK` in production.

## Deploy

```bash
npx supabase login
npx supabase link --project-ref zzxafxlmafrbhnrluhti
npx supabase secrets set CHAPA_SECRET_KEY="…" CHAPA_WEBHOOK_SECRET="…" PUBLIC_SITE_URL="https://…"
npx supabase functions deploy chapa-webhook --no-verify-jwt
npx supabase functions deploy chapa-initialize --no-verify-jwt
npx supabase functions deploy chapa-verify --no-verify-jwt
```

Run SQL migrations through **007** and **008** (`008_payment_security_hardening.sql`) before live money.

## Flow (security)

1. Guest pays → `chapa-initialize` (secret on Supabase)
2. Chapa → `chapa-webhook` (HMAC required)
3. Server calls Chapa **Verify API** (never trust webhook body alone)
4. `confirm_order_payment` checks **amount + currency** match the order
5. Only then status → `paid` and the order desk shows it

Backup: success page → `chapa-verify` (same Verify + amount check).

See **`docs/payment-security-checklist.md`** before switching to live keys.
