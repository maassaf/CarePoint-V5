#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# CarePoint Entorno V4 - independent online UAT installer/updater.
# Synthetic/non-production only. It never writes to the V3 checkout or V3 Docker project.
#
# The control scripts may evolve, but every deployment must name an exact application SHA.
V4_TARGET_SHA="${V4_TARGET_SHA:-}"
V4_REMOTE_URL="${V4_REMOTE_URL:-ssh://git@127.0.0.1:2222/netctc/CarePoint-V4.git}"
V4_GIT_SSH_COMMAND="${V4_GIT_SSH_COMMAND:-ssh -i /root/.ssh/forgejo-local-ed25519 -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -p 2222}"

CONTROL_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
V4_PARENT="/opt/carepoint-v4/app"
V4_REPO="$V4_PARENT/CarePoint-V4"
COMPOSE_FILE="$CONTROL_ROOT/ops/test-v4/compose.yaml"
SECRETS_DIR="/root/.config/carepoint-v4"
SECRETS_FILE="$SECRETS_DIR/runtime-secrets.sh"
REPORT_DIR="/root/carepoint-v4-reports"

# Read-only references used only to prove V3 was not modified.
V3_REPO="/opt/carepoint-v3/app/CarePoint-New"

PUBLIC_IP="${V4_PUBLIC_IP:-167.86.92.207}"
V4_TEST_API_DOMAIN="${V4_TEST_API_DOMAIN:-apiv4.${PUBLIC_IP}.nip.io}"
V4_TEST_ADMIN_DOMAIN="${V4_TEST_ADMIN_DOMAIN:-adminv4.${PUBLIC_IP}.nip.io}"
V4_TEST_PATIENT_DOMAIN="${V4_TEST_PATIENT_DOMAIN:-patientv4.${PUBLIC_IP}.nip.io}"
V4_TEST_DOCTOR_DOMAIN="${V4_TEST_DOCTOR_DOMAIN:-doctorv4.${PUBLIC_IP}.nip.io}"
V4_TEST_PROVIDER_DOMAIN="${V4_TEST_PROVIDER_DOMAIN:-providerv4.${PUBLIC_IP}.nip.io}"
V4_TEST_TRANSPORT_PROVIDER_DOMAIN="${V4_TEST_TRANSPORT_PROVIDER_DOMAIN:-transportproviderv4.${PUBLIC_IP}.nip.io}"
V4_CERTBOT_EMAIL="${V4_CERTBOT_EMAIL:-maassaf@gmail.com}"
V4_BOOTSTRAP_ADMIN_EMAIL="${V4_BOOTSTRAP_ADMIN_EMAIL:-admin@carepoint.test}"

V4_PORTS=(4400 3400 8480 8481 8482 8483)
V3_PORTS=(4300 3300 8380 8381 8382 8383)

PREFLIGHT_ONLY=false
SKIP_TLS=false
SKIP_RICH_DATA=false
SKIP_CACHE_CLEAN=false
ASSUME_YES=false

for arg in "$@"; do
  case "$arg" in
    --preflight-only) PREFLIGHT_ONLY=true ;;
    --skip-tls) SKIP_TLS=true ;;
    --skip-rich-data) SKIP_RICH_DATA=true ;;
    --skip-cache-clean) SKIP_CACHE_CLEAN=true ;;
    --yes|-y) ASSUME_YES=true ;;
    --target-sha=*) V4_TARGET_SHA="${arg#*=}" ;;
    -h|--help)
      cat <<'EOF'
Usage:
  sudo bash ops/test-v4/scripts/install-v4-on-vps.sh [options]

Options:
  --preflight-only     Run read-only safety checks; change nothing.
  --skip-tls           Install HTTP routing only; do not request TLS.
  --skip-rich-data     Keep current V4 database contents instead of resetting rich synthetic data.
  --skip-cache-clean   Do not prune Docker build cache older than 7 days.
  --yes, -y            Skip the interactive DEPLOY_ENTORNO_V4 confirmation.
  --target-sha=<sha>    Exact 40-character V4 commit SHA to deploy (required unless --preflight-only).

Application runtime:
  Deployments are always detached at the exact SHA supplied with --target-sha.

V4 host ports:
  API 4400, Admin 3400, Patient 8480, Doctor 8481,
  Provider 8482, Transport Provider 8483.

V3 is never stopped, restarted, checked out, merged, reset, or written by this installer.
EOF
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $arg" >&2
      exit 64
      ;;
  esac
done

log(){ printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die(){ echo "ERROR: $*" >&2; exit 1; }

require_root(){ [[ "${EUID}" -eq 0 ]] || die "Run this installer as root."; }
require_cmd(){ command -v "$1" >/dev/null 2>&1 || die "Required command not found: $1"; }

port_in_use(){
  local port="$1"
  ss -ltnH 2>/dev/null | awk '{print $4}' | grep -Eq "[:.]${port}$"
}

is_v4_container_port(){
  local port="$1"
  docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null |
    grep -Eq "^carepoint-v4-test-.*127\\.0\\.0\\.1:${port}->"
}

check_v4_ports(){
  local failures=0
  for port in "${V4_PORTS[@]}"; do
    if port_in_use "$port"; then
      if is_v4_container_port "$port"; then
        log "Port $port is already owned by the existing V4 stack; safe for V4 update."
      else
        echo "PORT CONFLICT: V4 port $port is already in use by a non-V4 process/container." >&2
        failures=1
      fi
    else
      log "V4 port $port is free."
    fi
  done
  [[ "$failures" -eq 0 ]] || die "Resolve V4 host-port conflicts before deployment."
}

V3_HEAD_BEFORE=""
V3_CONTAINERS_BEFORE=""
V3_RUNTIME_BEFORE=""
V3_LISTENING_PORTS_BEFORE=""

capture_v3_state(){
  if [[ -d "$V3_REPO/.git" ]]; then
    V3_HEAD_BEFORE="$(git -C "$V3_REPO" rev-parse HEAD)"
    log "V3 read-only checkpoint: $V3_HEAD_BEFORE"
  else
    echo "WARNING: V3 checkout was not found at $V3_REPO; Git immutability cannot be compared." >&2
  fi

  V3_CONTAINERS_BEFORE="$(docker ps --filter 'name=carepoint-v3-test-' --format '{{.ID}} {{.Names}}' | sort || true)"
  V3_RUNTIME_BEFORE="$(
    for name in $(docker ps --filter 'name=carepoint-v3-test-' --format '{{.Names}}' | sort); do
      docker inspect "$name" --format '{{.Id}} {{.Name}} {{.State.StartedAt}} {{.RestartCount}}'
    done
  )"
  if [[ -n "$V3_CONTAINERS_BEFORE" ]]; then
    log "Captured V3 container identities, start timestamps and restart counters for no-touch verification."
  else
    echo "WARNING: no running carepoint-v3-test containers detected." >&2
  fi

  for port in "${V3_PORTS[@]}"; do
    if port_in_use "$port"; then
      V3_LISTENING_PORTS_BEFORE="${V3_LISTENING_PORTS_BEFORE} ${port}"
      log "V3 port $port is listening; V4 will not use it."
    else
      echo "WARNING: expected V3 port $port is not currently listening." >&2
    fi
  done
}

check_resources(){
  log "Host resource summary:"
  free -h || true
  df -h / || true
  docker system df || true

  local available_kb
  available_kb="$(awk '/MemAvailable:/ {print $2}' /proc/meminfo)"
  if [[ -n "$available_kb" && "$available_kb" -lt 3145728 ]]; then
    echo "WARNING: less than ~3 GiB RAM available. V3 + V4 may be unstable during image builds." >&2
  fi

  local free_kb
  free_kb="$(df -Pk / | awk 'NR==2 {print $4}')"
  if [[ -n "$free_kb" && "$free_kb" -lt 20971520 ]]; then
    echo "WARNING: less than ~20 GiB disk free. Docker builds may exhaust disk." >&2
  fi
}

check_competing_builds(){
  local active_actions
  active_actions="$(docker ps --format '{{.Names}}' | grep -Ec '^FORGEJO-ACTIONS-TASK-' || true)"
  if [[ "$active_actions" -gt 0 ]]; then
    docker ps --format '{{.Names}} {{.Status}}' | grep '^FORGEJO-ACTIONS-TASK-' >&2 || true
    die "Forgejo Actions jobs are active. Finish CI before starting the memory-intensive V4 image build."
  fi
  log "No active Forgejo Actions job containers detected."
}

check_domains(){
  local failures=0
  local domains=(
    "$V4_TEST_API_DOMAIN"
    "$V4_TEST_ADMIN_DOMAIN"
    "$V4_TEST_PATIENT_DOMAIN"
    "$V4_TEST_DOCTOR_DOMAIN"
    "$V4_TEST_PROVIDER_DOMAIN"
    "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN"
  )
  for domain in "${domains[@]}"; do
    local resolved
    resolved="$(getent ahostsv4 "$domain" 2>/dev/null | awk 'NR==1 {print $1}' || true)"
    if [[ "$resolved" == "$PUBLIC_IP" ]]; then
      log "DNS OK: $domain -> $resolved"
    else
      echo "WARNING: $domain resolves to '${resolved:-<nothing>}' instead of $PUBLIC_IP." >&2
      failures=1
    fi
  done
  [[ "$failures" -eq 0 ]] || echo "WARNING: V4 TLS issuance may fail until all nip.io names resolve." >&2
}

ensure_packages(){
  require_cmd git
  require_cmd docker
  require_cmd ss
  require_cmd curl
  require_cmd openssl
  require_cmd python3
  docker compose version >/dev/null || die "Docker Compose plugin is required."

  local need_apt=false
  command -v nginx >/dev/null 2>&1 || need_apt=true
  command -v certbot >/dev/null 2>&1 || need_apt=true
  if [[ "$need_apt" == "true" ]]; then
    log "Installing Nginx/Certbot prerequisites."
    apt-get update
    DEBIAN_FRONTEND=noninteractive apt-get install -y nginx certbot python3-certbot-nginx
  fi
}

prepare_exact_runtime(){
  mkdir -p "$V4_PARENT"

  if [[ ! -d "$V4_REPO/.git" ]]; then
    log "Cloning independent CarePoint-V4 runtime checkout into $V4_REPO"
    GIT_SSH_COMMAND="$V4_GIT_SSH_COMMAND" git clone "$V4_REMOTE_URL" "$V4_REPO"
  fi

  [[ -z "$(git -C "$V4_REPO" status --porcelain)" ]] ||
    die "V4 runtime checkout contains uncommitted changes. Resolve them before continuing."

  current_origin="$(git -C "$V4_REPO" remote get-url origin)"
  [[ "$current_origin" == "$V4_REMOTE_URL" ]] ||
    die "V4 runtime origin mismatch: expected $V4_REMOTE_URL, found $current_origin"

  log "Fetching V4 refs needed to resolve the requested application SHA."
  GIT_SSH_COMMAND="$V4_GIT_SSH_COMMAND" git -C "$V4_REPO" fetch --prune origin
  git -C "$V4_REPO" cat-file -e "${V4_TARGET_SHA}^{commit}" 2>/dev/null ||
    die "Pinned V4 commit $V4_TARGET_SHA is not present after fetch."

  git -C "$V4_REPO" checkout --detach "$V4_TARGET_SHA"
  [[ "$(git -C "$V4_REPO" rev-parse HEAD)" == "$V4_TARGET_SHA" ]] ||
    die "V4 runtime checkout did not land on the exact requested SHA."

  log "Exact V4 runtime prepared: $V4_TARGET_SHA"
}

generate_b64_secret(){ openssl rand -base64 32 | tr -d '\n'; }
generate_hex_secret(){ openssl rand -hex 32 | tr -d '\n'; }

prompt_secret(){
  local var_name="$1" prompt="$2" min_len="$3" confirm="${4:-false}"
  local value="${!var_name:-}"

  if [[ -n "$value" ]]; then
    [[ "${#value}" -ge "$min_len" ]] || die "$var_name is shorter than $min_len characters."
    return
  fi

  while true; do
    read -r -s -p "$prompt: " value
    echo
    if [[ "${#value}" -lt "$min_len" ]]; then
      echo "Value must contain at least $min_len characters." >&2
      continue
    fi
    if [[ "$confirm" == "true" ]]; then
      local again
      read -r -s -p "Confirm $prompt: " again
      echo
      [[ "$value" == "$again" ]] || { echo "Values do not match." >&2; continue; }
    fi
    printf -v "$var_name" '%s' "$value"
    export "$var_name"
    return
  done
}

persist_secret(){
  local name="$1" value="${!1}"
  printf 'export %s=%q\n' "$name" "$value" >>"$SECRETS_FILE.tmp"
}

load_or_create_secrets(){
  mkdir -p "$SECRETS_DIR"

  if [[ -f "$SECRETS_FILE" ]]; then
    chmod 600 "$SECRETS_FILE"
    # shellcheck disable=SC1090
    source "$SECRETS_FILE"
    log "Loaded existing V4 runtime secrets from $SECRETS_FILE"
  fi

  prompt_secret V4_TEST_POSTGRES_PASSWORD "V4 PostgreSQL password" 16 true
  prompt_secret V4_TEST_REDIS_PASSWORD "V4 Redis password" 16 true
  prompt_secret V4_BOOTSTRAP_ADMIN_PASSWORD "V4 Admin password for $V4_BOOTSTRAP_ADMIN_EMAIL" 16 true
  prompt_secret V4_CAREPOINT_TEST_FIXTURE_PASSWORD "Password shared by V4 synthetic fixture users" 16 true

  export V4_MFA_ENVELOPE_KEY_BASE64="${V4_MFA_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_CLINICAL_ENVELOPE_KEY_BASE64="${V4_CLINICAL_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_ORDER_ENVELOPE_KEY_BASE64="${V4_ORDER_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_ORDER_SIGNING_SECRET_BASE64="${V4_ORDER_SIGNING_SECRET_BASE64:-$(generate_b64_secret)}"
  export V4_DOCUMENT_ENVELOPE_KEY_BASE64="${V4_DOCUMENT_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_DOCUMENT_SIGNING_SECRET_BASE64="${V4_DOCUMENT_SIGNING_SECRET_BASE64:-$(generate_b64_secret)}"
  export V4_MESSAGING_ENVELOPE_KEY_BASE64="${V4_MESSAGING_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_TELEHEALTH_ENVELOPE_KEY_BASE64="${V4_TELEHEALTH_ENVELOPE_KEY_BASE64:-$(generate_b64_secret)}"
  export V4_TELEHEALTH_MOCK_SIGNING_SECRET="${V4_TELEHEALTH_MOCK_SIGNING_SECRET:-$(generate_b64_secret)}"
  export V4_REGISTRATION_OTP_PEPPER="${V4_REGISTRATION_OTP_PEPPER:-$(generate_hex_secret)}"

  : >"$SECRETS_FILE.tmp"
  chmod 600 "$SECRETS_FILE.tmp"
  for name in \
    V4_TEST_POSTGRES_PASSWORD V4_TEST_REDIS_PASSWORD V4_BOOTSTRAP_ADMIN_PASSWORD V4_CAREPOINT_TEST_FIXTURE_PASSWORD \
    V4_MFA_ENVELOPE_KEY_BASE64 V4_CLINICAL_ENVELOPE_KEY_BASE64 V4_ORDER_ENVELOPE_KEY_BASE64 \
    V4_ORDER_SIGNING_SECRET_BASE64 V4_DOCUMENT_ENVELOPE_KEY_BASE64 V4_DOCUMENT_SIGNING_SECRET_BASE64 \
    V4_MESSAGING_ENVELOPE_KEY_BASE64 V4_TELEHEALTH_ENVELOPE_KEY_BASE64 V4_TELEHEALTH_MOCK_SIGNING_SECRET \
    V4_REGISTRATION_OTP_PEPPER
  do
    persist_secret "$name"
  done
  mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
  chmod 600 "$SECRETS_FILE"
  log "Persistent V4 runtime secrets are stored outside Git at $SECRETS_FILE (0600)."
}

export_runtime(){
  export V4_TEST_API_DOMAIN V4_TEST_ADMIN_DOMAIN V4_TEST_PATIENT_DOMAIN V4_TEST_DOCTOR_DOMAIN
  export V4_TEST_PROVIDER_DOMAIN V4_TEST_TRANSPORT_PROVIDER_DOMAIN
  export V4_CERTBOT_EMAIL V4_BOOTSTRAP_ADMIN_EMAIL

  export V4_CAREPOINT_API_PUBLIC_BASE="https://${V4_TEST_API_DOMAIN}/api/v1"
  export V4_RELEASE_VERSION="entorno-v4"
  export V4_RELEASE_SHA="$V4_TARGET_SHA"
  export V4_EXPECTED_SOURCE_SHA="$V4_TARGET_SHA"
  export CAREPOINT_V4_SOURCE_DIR="$V4_REPO"
  export V4_REGISTRATION_OTP_DELIVERY_MODE="display"

  export V4_CAREPOINT_RICH_TEST_DATA_CONFIRM="RESET_AND_CREATE_RICH_SYNTHETIC_DATA"
  export V4_CAREPOINT_TEST_FIXTURE_EMAIL_DOMAIN="carepoint.test"
  export V4_CAREPOINT_TEST_FIXTURE_TIMEZONE="Asia/Riyadh"
  export V4_CAREPOINT_RICH_TEST_PATIENT_COUNT="300"
  export V4_CAREPOINT_RICH_TEST_DOCTORS_PER_SPECIALTY="2"
  export V4_CAREPOINT_RICH_TEST_PROVIDERS_PER_CATEGORY="2"
}

clean_build_cache(){
  if [[ "$SKIP_CACHE_CLEAN" == "true" ]]; then
    log "Docker build-cache cleanup skipped."
    return
  fi
  log "Pruning Docker build cache older than seven days; running containers/images/volumes are preserved."
  docker builder prune -af --filter 'until=168h' || true
}

compose(){
  docker compose -f "$COMPOSE_FILE" "$@"
}

had_v4_before=false
nginx_site_created_by_run=false

rollback_on_error(){
  local code="$?"
  trap - ERR
  echo >&2
  echo "V4 INSTALLATION FAILED (exit $code)." >&2

  if [[ "$had_v4_before" == "false" ]]; then
    echo "Rolling back newly-created V4 runtime without deleting V4 volumes..." >&2
    compose down --remove-orphans || true
    if [[ "$nginx_site_created_by_run" == "true" ]]; then
      rm -f /etc/nginx/sites-enabled/carepoint-v4-test
      rm -f /etc/nginx/sites-available/carepoint-v4-test
      nginx -t && systemctl reload nginx || true
    fi
  else
    echo "A V4 stack existed before this run; automatic teardown is skipped to protect existing V4 data." >&2
  fi

  echo "V3 was not targeted by this rollback." >&2
  exit "$code"
}

verify_runtime_image_revision(){
  local expected="$V4_TARGET_SHA" image actual
  image="carepoint-v4-test-rich-test-data"
  docker image inspect "$image" >/dev/null 2>&1 || die "Expected V4 rich-data image was not built: $image"
  actual="$(docker image inspect --format='{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image" 2>/dev/null || true)"
  [[ "$actual" == "$expected" ]] ||
    die "V4 rich-data image revision mismatch: expected $expected, found ${actual:-<missing>}."
  log "V4 rich-data image label matches exact requested SHA $expected."
}

verify_auth_runtime(){
  local patient_payload patient_body patient_code admin_payload admin_body admin_code
  patient_payload="$(mktemp)"
  patient_body="$(mktemp)"
  admin_payload="$(mktemp)"
  admin_body="$(mktemp)"
  chmod 600 "$patient_payload" "$patient_body" "$admin_payload" "$admin_body"

  V4_AUTH_SMOKE_PASSWORD="$V4_CAREPOINT_TEST_FIXTURE_PASSWORD" python3 - <<'PY' >"$patient_payload"
import json, os
print(json.dumps({"email":"pac001@carepoint.test","password":os.environ["V4_AUTH_SMOKE_PASSWORD"]}))
PY

  patient_code="$(curl --silent --show-error --max-time 15 \
    -o "$patient_body" -w '%{http_code}' \
    -X POST http://127.0.0.1:4400/api/v1/iam/login \
    -H 'Content-Type: application/json' \
    --data-binary @"$patient_payload")"
  if [[ "$patient_code" != "200" && "$patient_code" != "201" ]]; then
    echo "V4 patient auth smoke failed with HTTP $patient_code." >&2
    cat "$patient_body" >&2
    rm -f "$patient_payload" "$patient_body" "$admin_payload" "$admin_body"
    return 1
  fi

  python3 - "$patient_body" <<'PY'
import json, sys
data=json.load(open(sys.argv[1],encoding="utf-8"))
required=("sessionId","accessToken","refreshToken")
missing=[name for name in required if not isinstance(data.get(name),str) or not data[name]]
if missing:
    raise SystemExit("V4 patient auth smoke returned no usable session: "+",".join(missing))
PY

  V4_AUTH_SMOKE_PASSWORD="$V4_BOOTSTRAP_ADMIN_PASSWORD" V4_AUTH_SMOKE_EMAIL="$V4_BOOTSTRAP_ADMIN_EMAIL" python3 - <<'PY' >"$admin_payload"
import json, os
print(json.dumps({"email":os.environ["V4_AUTH_SMOKE_EMAIL"],"password":os.environ["V4_AUTH_SMOKE_PASSWORD"]}))
PY

  admin_code="$(curl --silent --show-error --max-time 15 \
    -o "$admin_body" -w '%{http_code}' \
    -X POST http://127.0.0.1:4400/api/v1/iam/login \
    -H 'Content-Type: application/json' \
    --data-binary @"$admin_payload")"
  if [[ "$admin_code" != "200" && "$admin_code" != "201" ]]; then
    echo "V4 admin auth smoke failed with HTTP $admin_code." >&2
    cat "$admin_body" >&2
    rm -f "$patient_payload" "$patient_body" "$admin_payload" "$admin_body"
    return 1
  fi

  python3 - "$admin_body" <<'PY'
import json, sys
data=json.load(open(sys.argv[1],encoding="utf-8"))
if data.get("requiresMfa") is True:
    if not isinstance(data.get("challengeId"),str) or not data["challengeId"]:
        raise SystemExit("V4 admin auth smoke returned an invalid MFA challenge.")
elif not isinstance(data.get("sessionId"),str) or not data["sessionId"]:
    raise SystemExit("V4 admin auth smoke returned neither an MFA challenge nor a session.")
PY

  rm -f "$patient_payload" "$patient_body" "$admin_payload" "$admin_body"
  log "Authentication smoke passed for V4 synthetic patient and V4 admin."
}

deploy_v4(){
  if docker ps --format '{{.Names}}' | grep -q '^carepoint-v4-test-'; then
    had_v4_before=true
  fi

  # Rich reset truncates application data, therefore the final admin is created afterwards.
  local saved_admin_password="$V4_BOOTSTRAP_ADMIN_PASSWORD"
  unset V4_BOOTSTRAP_ADMIN_EMAIL V4_BOOTSTRAP_ADMIN_PASSWORD

  log "Building and starting the isolated V4 stack from exact SHA $V4_TARGET_SHA."
  bash "$CONTROL_ROOT/ops/test-v4/scripts/deploy.sh"

  if [[ "$SKIP_RICH_DATA" != "true" ]]; then
    verify_runtime_image_revision
  fi

  export V4_BOOTSTRAP_ADMIN_EMAIL="admin@carepoint.test"
  export V4_BOOTSTRAP_ADMIN_PASSWORD="$saved_admin_password"

  if [[ "$SKIP_RICH_DATA" != "true" ]]; then
    log "Stopping only V4 application surfaces while the guarded V4 rich-data reset runs."
    compose stop api admin patient-web doctor-web provider-web transport-provider-web || true

    log "Loading the V4 330-day rich synthetic dataset with doctors, providers, clinic locations and transport history."
    compose --profile rich-test-data run --rm rich-test-data

    log "Creating V4 admin after the rich reset."
    compose run --rm api npm run db:bootstrap

    log "Restarting only V4 application surfaces."
    compose up -d api admin patient-web doctor-web provider-web transport-provider-web
  else
    log "V4 rich dataset reset skipped."
    log "Ensuring V4 admin exists."
    compose run --rm api npm run db:bootstrap
  fi

  for _ in $(seq 1 60); do
    local status
    status="$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-api-1 2>/dev/null || true)"
    [[ "$status" == "healthy" ]] && break
    sleep 2
  done

  [[ "$(docker inspect --format='{{.State.Health.Status}}' carepoint-v4-test-api-1 2>/dev/null || true)" == "healthy" ]] ||
    die "V4 API did not become healthy after data load."

  log "Running local V4 smoke tests."
  bash "$CONTROL_ROOT/ops/test-v4/scripts/smoke.sh"

  log "Running V4 authentication smoke."
  verify_auth_runtime
}

configure_nginx_tls(){
  local site=/etc/nginx/sites-available/carepoint-v4-test
  local existing_tls=false

  if [[ ! -e "$site" ]]; then
    nginx_site_created_by_run=true
  elif grep -Eq 'listen[[:space:]]+443([[:space:]]+ssl)?' "$site"; then
    existing_tls=true
  fi

  if [[ "$SKIP_TLS" == "true" && "$existing_tls" == "true" ]]; then
    log "V4 TLS issuance skipped; preserving the existing HTTPS routing unchanged."
    nginx -t
    return
  fi

  log "Installing V4 Nginx routing in a dedicated carepoint-v4-test site."
  V4_ISSUE_TLS=false bash "$CONTROL_ROOT/ops/test-v4/scripts/install-nginx-tls.sh"

  if [[ "$SKIP_TLS" == "true" ]]; then
    log "V4 TLS issuance skipped; HTTP routing is installed because no existing HTTPS site was present."
    return
  fi

  check_domains
  log "Requesting/validating TLS for the six V4 nip.io domains."
  export V4_ISSUE_TLS=true
  export V4_CERTBOT_EMAIL
  bash "$CONTROL_ROOT/ops/test-v4/scripts/install-nginx-tls.sh"

  log "Running public V4 HTTPS verification."
  bash "$CONTROL_ROOT/ops/test-v4/scripts/verify-public.sh"
}

verify_v3_unchanged(){
  log "Verifying V3 remained untouched."

  if [[ -n "$V3_HEAD_BEFORE" ]]; then
    local after
    after="$(git -C "$V3_REPO" rev-parse HEAD)"
    [[ "$after" == "$V3_HEAD_BEFORE" ]] ||
      die "V3 Git HEAD changed during V4 deployment: before $V3_HEAD_BEFORE, after $after"
  fi

  if [[ -n "$V3_CONTAINERS_BEFORE" ]]; then
    local containers_after runtime_after
    containers_after="$(docker ps --filter 'name=carepoint-v3-test-' --format '{{.ID}} {{.Names}}' | sort || true)"
    [[ "$containers_after" == "$V3_CONTAINERS_BEFORE" ]] ||
      die "V3 running container identities changed during V4 deployment."

    runtime_after="$(
      for name in $(docker ps --filter 'name=carepoint-v3-test-' --format '{{.Names}}' | sort); do
        docker inspect "$name" --format '{{.Id}} {{.Name}} {{.State.StartedAt}} {{.RestartCount}}'
      done
    )"
    [[ "$runtime_after" == "$V3_RUNTIME_BEFORE" ]] ||
      die "V3 container runtime state changed during V4 deployment (restart/start timestamp drift detected)."
  fi

  for port in $V3_LISTENING_PORTS_BEFORE; do
    port_in_use "$port" || die "V3 port $port was listening before V4 deployment but stopped afterwards."
  done

  log "V3 no-touch verification passed."
}

final_report(){
  local report="$REPORT_DIR/v4-deploy-$(date '+%Y%m%d-%H%M%S').txt"
  mkdir -p "$REPORT_DIR"
  {
    echo "CarePoint Entorno V4 deployment report"
    date
    echo "Pinned V4 application SHA: $V4_TARGET_SHA"
    echo "Runtime V4 HEAD: $(git -C "$V4_REPO" rev-parse HEAD)"
    echo "V3 HEAD before: ${V3_HEAD_BEFORE:-not-captured}"
    if [[ -d "$V3_REPO/.git" ]]; then
      echo "V3 HEAD after:  $(git -C "$V3_REPO" rev-parse HEAD)"
    fi
    echo
    echo "V4 domains:"
    printf '%s\n' \
      "$V4_TEST_API_DOMAIN" "$V4_TEST_ADMIN_DOMAIN" "$V4_TEST_PATIENT_DOMAIN" \
      "$V4_TEST_DOCTOR_DOMAIN" "$V4_TEST_PROVIDER_DOMAIN" "$V4_TEST_TRANSPORT_PROVIDER_DOMAIN"
    echo
    echo "Docker:"
    docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
    echo
    echo "Relevant listeners:"
    ss -ltnp | grep -E ':(3300|3400|4300|4400|8380|8381|8382|8383|8480|8481|8482|8483)\b' || true
    echo
    echo "Disk/RAM:"
    free -h
    df -h /
  } >"$report"
  chmod 600 "$report"
  log "V4 deployment report saved: $report"
}

main(){
  require_root
  require_cmd awk
  require_cmd grep
  require_cmd getent

  ensure_packages
  check_resources
  capture_v3_state
  check_v4_ports
  check_domains

  if [[ "$PREFLIGHT_ONLY" == "true" ]]; then
    log "V4 preflight-only mode complete. No changes were made."
    exit 0
  fi

  check_competing_builds

  [[ "$V4_TARGET_SHA" =~ ^[0-9a-f]{40}$ ]] ||
    die "Provide the exact 40-character V4 commit with --target-sha=<sha> (or V4_TARGET_SHA)."

  if [[ "$ASSUME_YES" != "true" ]]; then
    echo
    echo "V3 will remain active and read-only at: $V3_REPO"
    echo "V4 runtime will be installed at: $V4_REPO"
    echo "V4 exact application SHA: $V4_TARGET_SHA"
    echo "V4 ports: 4400, 3400, 8480, 8481, 8482, 8483"
    echo "V4 rich synthetic dataset reset: $([[ "$SKIP_RICH_DATA" == "true" ]] && echo NO || echo YES)"
    echo "V4 TLS issuance: $([[ "$SKIP_TLS" == "true" ]] && echo NO || echo YES)"
    echo
    read -r -p "Type DEPLOY_ENTORNO_V4 to continue: " confirmation
    [[ "$confirmation" == "DEPLOY_ENTORNO_V4" ]] || die "Deployment cancelled."
  fi

  trap rollback_on_error ERR

  prepare_exact_runtime
  load_or_create_secrets
  export_runtime
  clean_build_cache
  deploy_v4
  configure_nginx_tls
  verify_v3_unchanged
  final_report

  trap - ERR

  echo
  echo "============================================================"
  echo "CAREPOINT ENTORNO V4 DEPLOYMENT COMPLETE"
  echo "============================================================"
  echo "V3 remained active and untouched."
  echo "V4 runtime repository: $V4_REPO"
  echo "V4 exact application SHA: $(git -C "$V4_REPO" rev-parse HEAD)"
  echo "API: https://$V4_TEST_API_DOMAIN"
  echo "Admin: https://$V4_TEST_ADMIN_DOMAIN"
  echo "Patient: https://$V4_TEST_PATIENT_DOMAIN"
  echo "Doctor: https://$V4_TEST_DOCTOR_DOMAIN"
  echo "Provider: https://$V4_TEST_PROVIDER_DOMAIN"
  echo "Transport Provider: https://$V4_TEST_TRANSPORT_PROVIDER_DOMAIN"
  echo "V4 admin account: $V4_BOOTSTRAP_ADMIN_EMAIL"
  echo "V4 fixture user example: pac001@carepoint.test"
  echo "Secrets file: $SECRETS_FILE (0600, outside repository)"
  echo
  echo "No .env file was created."
}

main "$@"
