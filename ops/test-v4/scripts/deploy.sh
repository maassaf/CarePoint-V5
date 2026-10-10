#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
COMPOSE_FILE="$ROOT_DIR/ops/test-v4/compose.yaml"

required_vars=(
  V4_TEST_API_DOMAIN V4_TEST_ADMIN_DOMAIN V4_TEST_PATIENT_DOMAIN V4_TEST_DOCTOR_DOMAIN
  V4_TEST_PROVIDER_DOMAIN V4_TEST_TRANSPORT_PROVIDER_DOMAIN
  V4_CAREPOINT_API_PUBLIC_BASE V4_TEST_POSTGRES_PASSWORD V4_TEST_REDIS_PASSWORD
  V4_MFA_ENVELOPE_KEY_BASE64 V4_CLINICAL_ENVELOPE_KEY_BASE64 V4_ORDER_ENVELOPE_KEY_BASE64
  V4_ORDER_SIGNING_SECRET_BASE64 V4_DOCUMENT_ENVELOPE_KEY_BASE64 V4_DOCUMENT_SIGNING_SECRET_BASE64
  V4_MESSAGING_ENVELOPE_KEY_BASE64 V4_TELEHEALTH_ENVELOPE_KEY_BASE64
  V4_TELEHEALTH_MOCK_SIGNING_SECRET V4_REGISTRATION_OTP_PEPPER
)

for name in "${required_vars[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    echo "ERROR: required variable $name is not set" >&2
    exit 2
  fi
done

if [[ "$V4_CAREPOINT_API_PUBLIC_BASE" != "https://${V4_TEST_API_DOMAIN}/api/v1" ]]; then
  echo "ERROR: V4_CAREPOINT_API_PUBLIC_BASE must equal https://${V4_TEST_API_DOMAIN}/api/v1" >&2
  exit 2
fi

if [[ "${#V4_REGISTRATION_OTP_PEPPER}" -lt 32 ]]; then
  echo "ERROR: V4_REGISTRATION_OTP_PEPPER must contain at least 32 characters" >&2
  exit 2
fi

export V4_REGISTRATION_OTP_DELIVERY_MODE="${V4_REGISTRATION_OTP_DELIVERY_MODE:-display}"
if [[ "$V4_REGISTRATION_OTP_DELIVERY_MODE" != "display" && "$V4_REGISTRATION_OTP_DELIVERY_MODE" != "sms" ]]; then
  echo "ERROR: V4_REGISTRATION_OTP_DELIVERY_MODE must be display or sms" >&2
  exit 2
fi

if [[ "$V4_REGISTRATION_OTP_DELIVERY_MODE" == "sms" ]]; then
  if [[ -z "${V4_TWILIO_ACCOUNT_SID:-}" || -z "${V4_TWILIO_AUTH_TOKEN:-}" ]]; then
    echo "ERROR: V4_TWILIO_ACCOUNT_SID and V4_TWILIO_AUTH_TOKEN are required in SMS mode" >&2
    exit 2
  fi
  if [[ -z "${V4_TWILIO_FROM_NUMBER:-}" && -z "${V4_TWILIO_MESSAGING_SERVICE_SID:-}" ]]; then
    echo "ERROR: set V4_TWILIO_FROM_NUMBER or V4_TWILIO_MESSAGING_SERVICE_SID in SMS mode" >&2
    exit 2
  fi
fi

command -v docker >/dev/null 2>&1 || { echo "ERROR: Docker is required." >&2; exit 2; }
docker compose version >/dev/null

export CAREPOINT_V4_SOURCE_DIR="${CAREPOINT_V4_SOURCE_DIR:-$ROOT_DIR}"
source_sha="$(git -C "$CAREPOINT_V4_SOURCE_DIR" rev-parse --verify HEAD 2>/dev/null)" || {
  echo "ERROR: CAREPOINT_V4_SOURCE_DIR must point to a healthy CarePoint-V4 Git checkout." >&2
  exit 2
}

# Fail closed before any Docker build or migration; the installer already exports the pin.
"$ROOT_DIR/ops/test-v4/scripts/verify-source-tree.sh" "$CAREPOINT_V4_SOURCE_DIR" "${V4_EXPECTED_SOURCE_SHA:-}"
export V4_RELEASE_SHA="${V4_RELEASE_SHA:-$source_sha}"
export V4_RELEASE_VERSION="${V4_RELEASE_VERSION:-entorno-v4}"

if [[ "$V4_RELEASE_SHA" != "$source_sha" ]]; then
  echo "ERROR: V4_RELEASE_SHA ($V4_RELEASE_SHA) does not match source HEAD ($source_sha)." >&2
  exit 2
fi

if [[ -n "${V4_EXPECTED_SOURCE_SHA:-}" && "$source_sha" != "$V4_EXPECTED_SOURCE_SHA" ]]; then
  echo "ERROR: source HEAD $source_sha does not match pinned V4_EXPECTED_SOURCE_SHA $V4_EXPECTED_SOURCE_SHA." >&2
  exit 2
fi

export COMPOSE_PARALLEL_LIMIT="${V4_COMPOSE_PARALLEL_LIMIT:-1}"
compose(){ docker compose -f "$COMPOSE_FILE" "$@"; }

echo "==> Validating V4 Compose configuration"
compose config >/dev/null

echo "==> Building exact V4 source SHA $source_sha with serialized service builds"
v4_build_services=(api migrate rich-test-data admin patient-web doctor-web provider-web transport-provider-web)
for service in "${v4_build_services[@]}"; do
  echo "==> Building V4 service: $service"
  compose --profile rich-test-data build --pull "$service"
done

echo "==> Starting isolated V4 PostgreSQL and Redis"
compose up -d postgres redis

for _ in $(seq 1 60); do
  pg_status="$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-postgres-1 2>/dev/null || true)"
  redis_status="$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-redis-1 2>/dev/null || true)"
  [[ "$pg_status" == "healthy" && "$redis_status" == "healthy" ]] && break
  sleep 2
done

[[ "$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-postgres-1 2>/dev/null || true)" == "healthy" ]] || {
  echo "ERROR: V4 PostgreSQL did not become healthy" >&2
  exit 1
}
[[ "$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-redis-1 2>/dev/null || true)" == "healthy" ]] || {
  echo "ERROR: V4 Redis did not become healthy" >&2
  exit 1
}

echo "==> Applying Prisma migrations to the V4-only database"
compose run --rm migrate

echo "==> Starting complete V4 online test stack"
compose up -d api admin patient-web doctor-web provider-web transport-provider-web

echo "==> Waiting for V4 API health"
for _ in $(seq 1 60); do
  status="$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-api-1 2>/dev/null || true)"
  [[ "$status" == "healthy" ]] && break
  sleep 2
done

[[ "$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-api-1 2>/dev/null || true)" == "healthy" ]] || {
  echo "ERROR: V4 API did not become healthy. Inspect logs with:" >&2
  echo "docker compose -f $COMPOSE_FILE logs api" >&2
  exit 1
}

echo
printf 'CarePoint V4 online test stack started\n'
printf '  API (host loopback):      http://127.0.0.1:4400\n'
printf '  Admin (host loopback):    http://127.0.0.1:3400\n'
printf '  Patient web (loopback):   http://127.0.0.1:8480\n'
printf '  Doctor web (loopback):    http://127.0.0.1:8481\n'
printf '  Provider web (loopback):  http://127.0.0.1:8482\n'
printf '  Transport provider web:   http://127.0.0.1:8483\n'
printf '  Exact source SHA:          %s\n' "$source_sha"
