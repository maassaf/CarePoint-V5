#!/usr/bin/env bash
set -Eeuo pipefail

required_vars=(
  V4_TEST_API_DOMAIN V4_TEST_ADMIN_DOMAIN V4_TEST_PATIENT_DOMAIN
  V4_TEST_DOCTOR_DOMAIN V4_TEST_PROVIDER_DOMAIN V4_TEST_TRANSPORT_PROVIDER_DOMAIN
)
for name in "${required_vars[@]}"; do
  [[ -n "${!name:-}" ]] || { echo "ERROR: required variable $name is not set." >&2; exit 2; }
done

check_https() {
  local name="$1" url="$2"
  printf '%-26s %s ... ' "$name" "$url"
  if curl --fail --silent --show-error --location --retry 3 --retry-delay 2 \
      --connect-timeout 5 --max-time 20 "$url" >/dev/null; then
    echo PASS
  else
    echo FAIL
    return 1
  fi
}

check_flutter_public() {
  local name="$1" domain="$2"
  check_https "$name root" "https://${domain}/" || return 1
  check_https "$name bootstrap" "https://${domain}/flutter_bootstrap.js" || return 1
  check_https "$name main" "https://${domain}/main.dart.js" || return 1
  check_https "$name health" "https://${domain}/healthz" || return 1
}

check_http_redirect() {
  local name="$1" domain="$2"
  local effective
  printf '%-26s http://%s -> HTTPS ... ' "$name" "$domain"
  effective="$(curl --silent --show-error --location --max-redirs 5 \
    --connect-timeout 5 --max-time 20 -o /dev/null -w '%{url_effective}' "http://${domain}/")" || {
      echo FAIL
      return 1
    }
  [[ "$effective" == https://* ]] && echo PASS || { echo "FAIL ($effective)"; return 1; }
}

failed=0
check_https "V4 API" "https://${V4_TEST_API_DOMAIN}/api/v1/services/search" || failed=1
check_https "V4 Admin" "https://${V4_TEST_ADMIN_DOMAIN}/login" || failed=1
check_flutter_public "V4 Patient" "$V4_TEST_PATIENT_DOMAIN" || failed=1
check_flutter_public "V4 Doctor" "$V4_TEST_DOCTOR_DOMAIN" || failed=1
check_flutter_public "V4 Provider" "$V4_TEST_PROVIDER_DOMAIN" || failed=1
check_flutter_public "V4 Transport" "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN" || failed=1

check_http_redirect "V4 API redirect" "$V4_TEST_API_DOMAIN" || failed=1
check_http_redirect "V4 Admin redirect" "$V4_TEST_ADMIN_DOMAIN" || failed=1
check_http_redirect "V4 Patient redirect" "$V4_TEST_PATIENT_DOMAIN" || failed=1
check_http_redirect "V4 Doctor redirect" "$V4_TEST_DOCTOR_DOMAIN" || failed=1
check_http_redirect "V4 Provider redirect" "$V4_TEST_PROVIDER_DOMAIN" || failed=1
check_http_redirect "V4 Transport redirect" "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN" || failed=1

[[ "$failed" -eq 0 ]] || {
  echo "One or more public CarePoint V4 checks failed." >&2
  exit 1
}
echo "All public CarePoint V4 HTTPS, redirect and Flutter asset checks passed."
