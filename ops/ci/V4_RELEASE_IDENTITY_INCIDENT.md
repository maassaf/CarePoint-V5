# V4 release SHA identity mismatch — acceptance blocker

Detected on 2026-10-10 during fresh UAT of the currently installed V4 release.

## Verified, not inferred

| Observation | Value |
| --- | --- |
| Active directory symlink target | `/opt/carepoint-v4/releases/d312f4daadabc20edd412410f4df5ff874801b65` |
| Independently validated release checkout | **1,764 / 1,764 tracked files byte-for-byte match Git commit `d312f4daadabc20edd412410f4df5ff874801b65`** |
| Actual API `GET /api/v1/health` release.sha | `c0cbd542882038e17be2cd075f92df1b515450a2` |
| Actual API `GET /api/v1/health/ready` release.sha | `c0cbd542882038e17be2cd075f92df1b515450a2` |
| Git `main` in control repository | `c0cbd542882038e17be2cd075f92df1b515450a2` |
| API health / readiness | HTTP 200, PostgreSQL and Redis both ready |
| Public six V4 HTTPS surfaces | HTTP 200 with TLS validation |
| Release worktree Git metadata | `.git` points to a now-missing worktree metadata path; do **not** use `git -C current rev-parse` to establish provenance |
| Running API image executable code | **NOT independently attested**; checking source files cannot prove which image source commit was built |

This is **UAT-0002 FAIL** under the original acceptance criterion requiring the API to report its deployed runtime SHA. UAT-0001 and UAT-0003 PASS with fresh evidence. The 87 other current-release cases remain NOT_STARTED. The historical 90 PASS cases are not inherited by this release.

Evidence: `/opt/carepoint-v4/uat-ledger/evidence/V4-CURRENT-RELEASE-UAT-ENV-CHECK-20261010.json`.

## Guard now checked into PR #24

`.ci/v4-release-identity-guard.mjs --self-test` verifies fail-closed behavior without network calls. It is safe to run in the mandatory lightweight PR gate.

`.ci/v4-release-identity-guard.mjs --check` performs **read-only** comparisons against the active V4 release directory and localhost V4 health/ready endpoints. It currently **fails as intended** with `RELEASE_METADATA_MISMATCH expected=d312f4daadab reported=c0cbd5428820`.

## Safe resolution plan — pending controlled V4 maintenance authorization

1. Capture current V4 image ID, image build provenance, effective Compose variables, source SHA and UAT evidence. Do not use the broken release worktree metadata for attestation.
2. Trace why the deployed Compose stack supplied `V4_RELEASE_SHA=c0cbd542…` while `current` resolves to `d312f4da…`. Deployment script `ops/test-v4/scripts/deploy.sh` contains a check requiring the V4 release SHA to equal source HEAD; determine which deployment path last changed the running API.
3. Independently verify compiled image provenance, rather than updating only the `CAREPOINT_RELEASE_SHA` text to silence the guard. Prefer an image built from the intended reviewed source commit and stamped with its Git revision.
4. Under a V4-only authorized deployment window, apply the smallest corrected release or configuration change. Take snapshots and rollback references first. Do not touch V3, shared ports or unrelated runner/services.
5. Repeat both API checks, `--check` and authenticated UAT. Only change UAT-0002 to PASS when the running image, source commit and API-reported SHA are genuinely consistent.

**Do not merge PR #24 or redeploy automatically as a reaction to this discrepancy.** The CI changes can be reviewed independently. Product-level release acceptance remains incomplete.
