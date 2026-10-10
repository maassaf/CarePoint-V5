# CarePoint-V4 controlled release reconciliation (not executed)

## Confirmed on 2026-10-10

- Runtime API/Admin OCI labels and all four Flutter JavaScript builds identify `c0cbd542882038e17be2cd075f92df1b515450a2`.
- All six Compose workdir labels point to `/opt/dev-workspaces/CarePoint-New-v4-next/ops/test-v4` (workspace HEAD `a9670125`, three modified files). This label is **not proof** of actual source bytes.
- Managed `current` points to old source `d312f4da` (1,764/1,764 tracked blobs match). Its `.git` worktree link is broken. Control clone is clean at `c0cbd542`.
- V3/V4 health+ready HTTP 200. New UAT: 3 PASS / 1 FAIL (identity) / 86 NOT_STARTED. Evidence: `V4-COMPOSE-RUNTIME-PROVENANCE-20261010.json`.

## Prevention implemented on PR #24

- `deploy.sh` invokes `verify-source-tree.sh` **before build or migrations**. A 40-digit `V4_EXPECTED_SOURCE_SHA`, valid Git repository root, exact HEAD and clean tracked/untracked state are mandatory.
- `.ci/v4-deploy-source-preflight-contract.mjs --self-test` verifies a clean synthetic checkout passes and six unsafe cases fail. Clean V4 control checkout passes; dirty Compose workspace and broken old release checkout are rejected.
- These checks affect **future deployments only**; PR not merged, no active image rebuilt.

## Approved-maintenance-only transaction

1. Approve exact target commit and review source/migrations. Record V3 baseline, V4 image IDs, Compose origins, `current`, volume names, and sanitized effective config.
2. Take and verify rollback snapshots of V4 PostgreSQL, documents, image IDs and symlink. Avoid any shared Docker pruning.
3. Prepare a new clean Git release checkout pinned to the approved commit. Verify provenance against actual build contexts. Never build from dirty `/opt/dev-workspaces/CarePoint-New-v4-next`.
4. Within an authorized V4-only maintenance window, reconcile `current`, Compose source and runtime images using atomic pointer switch and explicit rollback. Do not cosmetically change the API-reported SHA.
5. Re-run API health/ready, all six web surfaces, OCI+Flutter asset attestation, source preflight and fresh authenticated UAT. Correct UAT-0002 only after coherence is proved.
6. If validation fails, restore the saved V4 pointer/images/data state and confirm V3 no-touch.

## Still blocked

- Explicit authorization for PR #24 merge and any V4 deployment or release pointer change.
- 44 integration scripts await independent approved test-only API credentials; isolated DB/Redis are stopped with no host ports.
- Current-release authenticated UAT and native iOS runner validation are pending.
