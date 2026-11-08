# CarePoint V4 — Tenth-wave candidate source gate

Date: 2026-11-08. Candidate branch `candidate/v4-ci-admin-otp-catalog-20261107` in the isolated linked worktree. Baseline `3ac07721ecf9bd515d17557bd6237c31c08d46e3`.

## Committed work

| Commit | Scope | Evidence |
| --- | --- | --- |
| `ac27c91` | English design and plan, explicit excluded security-policy questions | Scope decision only |
| `5c88bed` | Pending credential actions remain available in a `REQUEST_CHANGES` onboarding | New Node 18 source/model RED→GREEN and existing governance pagination tests |
| `7f174a0` | Patient dependent form awaits submission, retains fields on failure, acknowledges success/pending review and translates statuses in four locales | New Node 18 source-contract RED→GREEN, existing patient and admin dependent source smokes |

### Administration governance behavior

`PersistentOnboardingService.reviewCredential` already accepts `PENDING_REVIEW` and `REQUEST_CHANGES` cases. Rejecting one pending credential moves the parent to `REQUEST_CHANGES`; the old UI gate hid actions for remaining pending credentials. The changed UI condition now accepts either case state while requiring `credential.state === "PENDING"`. Whole-case approval remains restricted to `PENDING_REVIEW`; note requirements, request-changes controls, disabled-while-working behavior and permission checks are not modified.

### Patient family/dependent behavior

The Add/Edit dialog previously dismissed before POST/PATCH, so errors disposed form controllers and successful POST followed by list-reload failure lacked acknowledgement. The dialog now awaits the server response, blocks duplicate submits and cancellation during the pending request, retains form inputs with localized inline feedback on failure, and closes only on server acceptance. A pending-review acknowledgement precedes the list reload. Family statuses and form feedback have EN, AR, FR and ES strings. This does not create a new patient or grant dependent clinical access; backend status starts `PENDING_REVIEW` and switching still requires verified effective authority.

## RED / GREEN verification

- New `apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs`: baseline RED exit 1 with 4 pass and 1 failing `REQUEST_CHANGES/PENDING` assertion; after the one-line UI change, GREEN.
- New `services/api/scripts/v4-patient-dependents-submission-smoke.mjs`: baseline RED exit 1 with 48 missing source contracts; after the dialog/locales change, GREEN reporting 49 source contracts. These are **not** 49 executed Flutter widget tests.

Fresh root verification on Node `v18.19.1`:

1. All 11 prior clinical-metrics/chart source/model scripts passed, command exit 0.
2. New governance and clean pagination tests passed **8/8 TAP assertions**, command exit 0.
3. New dependent submission contract and existing `v2-patient-dependents-ui-smoke.mjs`, `v2-admin-dependent-review-ui-smoke.mjs` all passed, command exit 0.

Independent narrow reviews of both tasks returned PASS for candidate-only code changes. Admin reviewer also replayed the baseline assertion in memory. Patient reviewer confirmed in-dialog await, mount guards, retry state, all four controller disposals and no auto-grant paths. This is source/model evidence, not user-authenticated execution.

## Scope and preserved work

No changes to V3, main, live containers, server data, environment files, schema, auth permissions, API/backend, or prior V4 source gates. No dependency installation, push, merge, release, deployment, live calls or data regeneration. Three pre-existing user-modified files remain outside all new commits, and their contents were not inspected:

- `.ci/v4-adm02-unit-status-contract.test.mjs`
- `.ci/v4-negative-regression-matrix-contract.test.mjs`
- `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

Node 22 build/type check, Flutter/Dart analysis/widgets, mounted React UAT, Nest/Prisma real integration and authenticated page-by-page UAT are **NOT_RUN**. The broad npm suite was not run because it enters protected auth/workflow paths; `v2-dependents-smoke.mjs` depends on an existing built `dist` tree and was not used as a fresh source test.

## Deferred investigations and actual blockers

1. **Laboratory order mutation before resource authorization.** Source trace shows an `OTHER_PROVIDER` with category-level lab capability can write a result or validate an order then be denied on `getOrder`. The inspected models do not expose facility/tenant ownership, and the intended global versus delegated laboratory access rule is unsettled. Do not widen permissions or claim this is a proven live exploit. Next design must choose a consistent pre-write read/write authorization policy and then test both unauthorized zero-write and legitimate delegated access.
2. **Terminal credential re-review history.** Backend currently accepts a subsequent decision on an existing credential without requiring its state to remain `PENDING`; a single current-state record can be overwritten and audit metadata does not establish complete prior decision details. Needs separate governance/history decision and tests, not a hidden change in the UI gate.
3. **Old Organizations-save role error.** No matching Organizations CRUD screen or literal error was found on this candidate. Transport company operations allow ACTIVE ADMIN through their present RBAC. Capture exact served URL, build revision and backend denial audit before any permission change.
4. **Previously reported completed queue/archive behavior.** Current source already excludes completed onboarding states, archives credential documents and retains provenance-aware encrypted evidence. A visual/authenticated UAT is required to confirm any lingering issue on the deployed revision.
5. **Supported runtime:** Flutter form/widget testing, Node 22/React integration, clinical security, and concurrent PostgreSQL unit activation/deactivation remain outstanding gates before release.
