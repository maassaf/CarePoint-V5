# CarePoint V4 — Admin Governance Post-Action Queue Consistency

## Problem and scope

The Admin credential-review queue currently invokes `load()` after a successful application-level `approve` or `reject` action. If the subsequent GET fails, `load()` catches the error without replacing its existing rows. The already-processed application can therefore stay visible with enabled actions. The error banner is displayed, but the old row is still misleading.

This iteration is a **candidate-only, source-level UI consistency guard**, not evidence that a particular production failure occurred. The backend remains the authority for persistence, processing, archive, and all authorization.

## Expected behavior

1. Only after the server confirms a successful terminal `approve` or `reject`, remove that application's row from the local actionable queue before attempting the normal GET reload. Keep other rows.
2. A successful reload continues to replace all rows using the existing pending/request-changes server filtering. A failed reload leaves the successfully dismissed terminal row absent while showing the existing error.
3. A failed action response or a `401` redirect must **not** remove a row; preserve its review note on failure.
4. `request-changes`, `credential-verify`, and `credential-reject` are not terminal application transitions; they must not be locally removed.
5. Preserve pagination, existing category filters, working/disabled states, audit/archive backend contracts, and the explicit on-page refresh/retry path.

## Operational and validation boundaries

- Exact candidate worktree: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`.
- Modify only `apps/admin/components/ProviderGovernanceQueue.tsx` and its source-only scripts, plus this spec/plan. Do not open, change, stage, or commit the three pre-existing dirty `.ci` / release-gate ledger files.
- Use Node 18 source-level extracted-callback tests only. Node 22+ dependencies, mounted React, authenticated UAT, database, and deployments are out of scope and **NOT_RUN**.
- No V3, live services, credentials, `.env`, push, merge, or deploy.

## Ruling

The user's recurring authorization to continue unblocked work in parallel permits a small reversible candidate-only correction. No change to external environments or high-risk security behavior is authorized. The new local dismissal occurs only on confirmed terminal success and never represents a second backend write.
