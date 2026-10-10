#!/usr/bin/env bash
set -Eeuo pipefail

source_dir="${1:-}"
pinned_sha="${2:-}"
if [[ -z "$source_dir" || ! -d "$source_dir" || ! "$pinned_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "ERROR: provide an existing repository root and a pinned 40-character source SHA." >&2
  exit 2
fi
canonical_source="$(cd "$source_dir" && pwd -P)"
git_root="$(git -C "$canonical_source" rev-parse --show-toplevel 2>/dev/null)" || {
  echo "ERROR: the V4 source directory is not a healthy Git checkout." >&2
  exit 2
}
canonical_git_root="$(cd "$git_root" && pwd -P)"
if [[ "$canonical_git_root" != "$canonical_source" ]]; then
  echo "ERROR: the selected V4 source must be the Git repository root." >&2
  exit 2
fi
actual_sha="$(git -C "$canonical_source" rev-parse --verify 'HEAD^{commit}')"
if [[ "$actual_sha" != "$pinned_sha" ]]; then
  echo "ERROR: source HEAD does not match the explicitly pinned V4 release SHA." >&2
  exit 2
fi
dirty="$(git -C "$canonical_source" status --porcelain --untracked-files=normal)"
if [[ -n "$dirty" ]]; then
  echo "ERROR: V4 source checkout has modified/staged/untracked files; refusing non-reproducible build." >&2
  exit 2
fi
printf 'V4_DEPLOY_SOURCE_PREFLIGHT=PASS\n'
printf 'VERIFIED_GIT_SHA=%s\n' "$actual_sha"
