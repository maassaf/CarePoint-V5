#!/usr/bin/env bash
set -Eeuo pipefail

check_url() {
  local name="$1" url="$2"
  printf '%-26s %s ... ' "$name" "$url"
  if curl --fail --silent --show-error --max-time 10 "$url" >/dev/null; then
    echo PASS
  else
    echo FAIL
    return 1
  fi
}

check_flutter() {
  local name="$1" base="$2"
  check_url "$name root" "$base/" || return 1
  check_url "$name bootstrap" "$base/flutter_bootstrap.js" || return 1
  check_url "$name main" "$base/main.dart.js" || return 1
  check_url "$name health" "$base/healthz" || return 1
}

failed=0
check_url "V4 API live" "http://127.0.0.1:4400/api/live" || failed=1
check_url "V4 API health" "http://127.0.0.1:4400/health" || failed=1
check_url "V4 API ready" "http://127.0.0.1:4400/ready" || failed=1
check_url "V4 API search" "http://127.0.0.1:4400/api/v1/services/search" || failed=1
check_url "V4 Admin login" "http://127.0.0.1:3400/login" || failed=1
check_flutter "V4 Patient web" "http://127.0.0.1:8480" || failed=1
check_flutter "V4 Doctor web" "http://127.0.0.1:8481" || failed=1
check_flutter "V4 Provider web" "http://127.0.0.1:8482" || failed=1
check_flutter "V4 Transport web" "http://127.0.0.1:8483" || failed=1

if [[ "$failed" -ne 0 ]]; then
  echo "One or more local CarePoint V4 online test checks failed." >&2
  exit 1
fi

echo "All local CarePoint V4 API, web and Flutter asset checks passed."
