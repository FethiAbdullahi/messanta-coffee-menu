# Payment security checklist (before live Chapa)

Run with **TEST** keys first. Only then swap to live `CHASECK_` / `CHAPUBK_`.

## SQL / backend must be applied

- [ ] Migration `007_order_type.sql`
- [ ] Migration `008_payment_security_hardening.sql` (simulate revoked, amount check, staff transitions)
- [ ] Edge functions redeployed: `chapa-webhook`, `chapa-initialize`, `chapa-verify`
- [ ] Secrets: `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `PUBLIC_SITE_URL`
- [ ] Chapa dashboard: Receive webhook + failed payments ON; URL + secret match
- [ ] Vercel: **no** `VITE_ALLOW_PAYMENT_SIMULATE`
- [ ] Supabase Edge: **no** `ALLOW_UNVERIFIED_CHAPA_WEBHOOK`

## Hard locks (008)

| Lock | Behavior |
|------|----------|
| `simulate_order_payment` | `service_role` only — browser/anon cannot fake paid |
| `confirm_order_payment` | Requires Chapa verify amount/currency to match order |
| Staff `UPDATE status` | Only `paid→accepted→preparing→ready→completed` |
| Order items insert | Only while order is `pending_payment` |

## Scenario tests

### A — Happy path
1. Pay successfully (test mode).
2. Order becomes `paid` with `paid_at`, `payment_verified_at`, `finance_snapshot`.
3. Appears on `/orders` Incoming **only after** paid.

### B — Unpaid never on desk
1. Create order, do not pay / cancel Chapa.
2. Desk must not show it (`pending_payment` or `payment_failed`).

### C — Forged webhook
```bash
curl -i -X POST \
  'https://zzxafxlmafrbhnrluhti.supabase.co/functions/v1/chapa-webhook' \
  -H 'Content-Type: application/json' \
  -d '{"tx_ref":"messanta-fake","status":"success"}'
```
Expect **401**.

### D — Simulate abuse (must fail)
In browser console (anon key):
```js
await supabase.rpc('simulate_order_payment', { p_order_id: '<uuid>' })
```
Expect permission / execute denied.

### E — Return URL backup
Pay OK; if webhook is slow, `/order/success/:id` still ends `paid` via `chapa-verify`.

### F — Idempotent webhook
Deliver / replay the same success webhook twice → still one paid order.

### G — Staff cannot mark paid
Logged-in staff updating `status` from `pending_payment` → `paid` must error (`invalid_status_transition`).

## Go live

1. All boxes above green on TEST.
2. Rotate webhook secret (`openssl rand -hex 32`) into Chapa + Supabase.
3. Set live `CHAPA_SECRET_KEY` / public key on Edge + Vercel.
4. Redeploy functions + frontend.
5. One small live smoke payment, confirm desk + finance snapshot.
