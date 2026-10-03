#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
TEMPLATE="$ROOT_DIR/ops/test-v4/nginx/carepoint-v4-http.conf.template"
TARGET="/etc/nginx/sites-available/carepoint-v4-test"
LINK="/etc/nginx/sites-enabled/carepoint-v4-test"

required=(
  V4_TEST_API_DOMAIN V4_TEST_ADMIN_DOMAIN V4_TEST_PATIENT_DOMAIN
  V4_TEST_DOCTOR_DOMAIN V4_TEST_PROVIDER_DOMAIN V4_TEST_TRANSPORT_PROVIDER_DOMAIN
)
for name in "${required[@]}"; do
  [[ -n "${!name:-}" ]] || { echo "ERROR: $name is required" >&2; exit 2; }
done

for name in "${required[@]}"; do
  value="${!name}"
  if [[ ! "$value" =~ ^[A-Za-z0-9.-]+$ ]] || [[ "$value" == .* ]] || [[ "$value" == *..* ]]; then
    echo "ERROR: invalid hostname in $name" >&2
    exit 2
  fi
done

[[ "${EUID}" -eq 0 ]] || {
  echo "Run with sudo while preserving V4_TEST_*_DOMAIN variables: sudo -E bash $0" >&2
  exit 2
}

command -v nginx >/dev/null || { echo "ERROR: nginx is not installed" >&2; exit 2; }
command -v certbot >/dev/null || { echo "ERROR: certbot is not installed" >&2; exit 2; }

sed \
  -e "s/__API_DOMAIN__/${V4_TEST_API_DOMAIN}/g" \
  -e "s/__ADMIN_DOMAIN__/${V4_TEST_ADMIN_DOMAIN}/g" \
  -e "s/__PATIENT_DOMAIN__/${V4_TEST_PATIENT_DOMAIN}/g" \
  -e "s/__DOCTOR_DOMAIN__/${V4_TEST_DOCTOR_DOMAIN}/g" \
  -e "s/__PROVIDER_DOMAIN__/${V4_TEST_PROVIDER_DOMAIN}/g" \
  -e "s/__TRANSPORT_PROVIDER_DOMAIN__/${V4_TEST_TRANSPORT_PROVIDER_DOMAIN}/g" \
  "$TEMPLATE" >"$TARGET"

ln -sfn "$TARGET" "$LINK"
nginx -t
systemctl reload nginx

cat <<EOF
V4 Nginx HTTP routing installed in its own site:
  ${V4_TEST_API_DOMAIN}
  ${V4_TEST_ADMIN_DOMAIN}
  ${V4_TEST_PATIENT_DOMAIN}
  ${V4_TEST_DOCTOR_DOMAIN}
  ${V4_TEST_PROVIDER_DOMAIN}
  ${V4_TEST_TRANSPORT_PROVIDER_DOMAIN}
EOF

if [[ "${V4_ISSUE_TLS:-false}" != "true" ]]; then
  echo "TLS not requested. Set V4_ISSUE_TLS=true and V4_CERTBOT_EMAIL when ready."
  exit 0
fi

[[ -n "${V4_CERTBOT_EMAIL:-}" ]] || {
  echo "ERROR: V4_CERTBOT_EMAIL is required when V4_ISSUE_TLS=true" >&2
  exit 2
}

certbot --nginx \
  --non-interactive --agree-tos --redirect \
  --email "$V4_CERTBOT_EMAIL" \
  -d "$V4_TEST_API_DOMAIN" \
  -d "$V4_TEST_ADMIN_DOMAIN" \
  -d "$V4_TEST_PATIENT_DOMAIN" \
  -d "$V4_TEST_DOCTOR_DOMAIN" \
  -d "$V4_TEST_PROVIDER_DOMAIN" \
  -d "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN"

nginx -t
systemctl reload nginx
echo "V4 HTTPS enabled without modifying the V3 site configuration."
