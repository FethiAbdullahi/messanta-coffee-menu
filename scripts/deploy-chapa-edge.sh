#!/usr/bin/env bash
# Deploy Chapa Edge Functions + secrets to Supabase.
# Prerequisites: npx supabase login  (or SUPABASE_ACCESS_TOKEN)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck disable=SC1091
set -a
source .env
set +a

REF="${SUPABASE_PROJECT_REF:-zzxafxlmafrbhnrluhti}"
SITE="${PUBLIC_SITE_URL:-${VITE_PUBLIC_SITE_URL:-https://messanta-coffee-menu.vercel.app}}"

if [[ -z "${CHAPA_SECRET_KEY:-}" ]]; then
  echo "CHAPA_SECRET_KEY missing in .env" >&2
  exit 1
fi
if [[ -z "${CHAPA_WEBHOOK_SECRET:-}" ]]; then
  echo "CHAPA_WEBHOOK_SECRET missing in .env" >&2
  exit 1
fi

npx supabase link --project-ref "$REF"
npx supabase secrets set \
  "CHAPA_SECRET_KEY=${CHAPA_SECRET_KEY}" \
  "CHAPA_WEBHOOK_SECRET=${CHAPA_WEBHOOK_SECRET}" \
  "PUBLIC_SITE_URL=${SITE}"

npx supabase functions deploy chapa-webhook --no-verify-jwt
npx supabase functions deploy chapa-initialize --no-verify-jwt
npx supabase functions deploy chapa-verify --no-verify-jwt

echo ""
echo "Webhook URL:"
echo "  https://${REF}.supabase.co/functions/v1/chapa-webhook"
echo "Also run migration 007_order_type.sql in the SQL editor if not applied."
