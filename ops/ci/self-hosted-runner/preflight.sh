#!/usr/bin/env bash
set -Eeuo pipefail

fail() {
  printf 'FAIL: %s\n' "$*" >&2
  exit 1
}

warn() {
  printf 'WARN: %s\n' "$*" >&2
}

pass() {
  printf 'PASS: %s\n' "$*"
}

[[ "$(uname -s)" == "Linux" ]] || fail "Linux is required."
arch="$(uname -m)"
[[ "$arch" == "x86_64" ]] || fail "x86_64 is required for this runner profile; found $arch."
pass "Linux x86_64 host"

cpu_count="$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc)"
(( cpu_count >= 4 )) || fail "At least 4 logical CPUs are required; found $cpu_count."
pass "CPU capacity: $cpu_count logical CPUs"

mem_kib="$(awk '/MemTotal:/ {print $2}' /proc/meminfo)"
mem_gib=$(( mem_kib / 1024 / 1024 ))
(( mem_gib >= 8 )) || fail "At least 8 GiB RAM is required; found approximately ${mem_gib} GiB."
pass "Memory capacity: approximately ${mem_gib} GiB"

free_kib="$(df -Pk . | awk 'NR==2 {print $4}')"
free_gib=$(( free_kib / 1024 / 1024 ))
(( free_gib >= 40 )) || fail "At least 40 GiB free disk is required; found approximately ${free_gib} GiB."
pass "Free disk: approximately ${free_gib} GiB"

command -v curl >/dev/null 2>&1 || fail "curl is required."
curl --fail --silent --show-error --connect-timeout 5 --max-time 15 https://github.com/ >/dev/null   || fail "Cannot reach github.com over HTTPS."
curl --fail --silent --show-error --connect-timeout 5 --max-time 15 https://api.github.com/ >/dev/null   || fail "Cannot reach api.github.com over HTTPS."
pass "GitHub HTTPS connectivity"

command -v docker >/dev/null 2>&1 || fail "Docker Engine is required for CarePoint CI service-container jobs."
docker version >/dev/null 2>&1 || fail "Docker is installed but unavailable to the prospective runner account."
docker compose version >/dev/null 2>&1 || fail "Docker Compose plugin is required."
pass "Docker Engine and Compose available"

carepoint_containers="$(
  docker ps --format '{{.Names}}' 2>/dev/null     | grep -E '^(carepoint-v2|carepoint-v3|carepoint-v4|superagent|apiwhatsapp)'     || true
)"
if [[ -n "$carepoint_containers" ]]; then
  printf '%s\n' "$carepoint_containers" >&2
  fail "Application containers detected. Refusing to approve this shared application host as a CI runner."
fi
pass "No protected application containers detected"

if [[ "$(id -u)" -eq 0 ]]; then
  fail "Run the GitHub Actions runner under a dedicated non-root account."
fi
pass "Prospective runner account is non-root"

if sudo -n true >/dev/null 2>&1; then
  fail "Prospective runner account has passwordless sudo. Remove that privilege before registration."
fi
pass "No passwordless sudo detected"

warn "Preflight does not register a runner and does not validate GitHub account billing."
pass "Host is eligible for the isolated CarePoint V4 self-hosted fallback"
