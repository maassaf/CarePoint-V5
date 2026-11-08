# CarePoint V4 — Eighth and ninth wave source gate report

Date: 2026-11-08. Repository: isolated Forgejo candidate `candidate/v4-ci-admin-otp-catalog-20261107`.

## Scope and baseline

Baseline before these changes: `7bf462513b728c448662ed4bbd2fe2876f71b530`.

Commits:

| Commit | Scope |
| --- | --- |
| `adc837d` | English design and plan for metadata status and failed dashboard snapshot |
| `996291c` | Strict separation of observation metadata PATCH from activation `/status` |
| `51e14cd` | Suppress invalid chart empty-state copy after a failed unpublished dashboard snapshot |
| `8c9bcce` | English design and plan for draft activation prerequisite revalidation |
| `5f06b9f` | Transaction-local validation of parent and units before publishing a DRAFT observation version |

## Behavioral intent and boundaries

1. Observation type metadata updates reject arrays, non-nullish primitives and every own `active` field before database access. Nullish input remains an empty edit, and normal metadata fields retain their existing validation after lookup. The dedicated `/status` endpoint retains strict boolean validation and Admin callers already use it. This intentionally requires external callers that previously used metadata PATCH for activation to switch to `/status`.
2. Patient vitals chart has three distinct states: unpublished pending snapshot (spinner), unpublished failed snapshot (no misleading chart empty text; global error/retry remains), and published snapshot (genuine catalog/history empty, loading, error and populated history states unchanged).
3. Draft observation-type activation revalidates active parent, valid bounded persisted allowed codes and canonical inclusion, active existence of every allowed unit and dimension parity **inside** the existing Serializable transaction, ahead of retirement, activation and success audit. Existing ACTIVE idempotency, missing-version and non-DRAFT handling remain.

## RED and GREEN evidence

Before each implementation, the corresponding new Node 18 regression was run against unchanged source and failed on the expected missing production guard:

- `v4-observation-metadata-status-separation.test.mjs`: RED exit 1 on accepted own `active=true`.
- `v4-patient-home-chart-failed-snapshot-smoke.mjs`: RED exit 1 on absent failed-snapshot suppression branch.
- `v4-observation-draft-activation-revalidation.test.mjs`: RED exit 1 on accepted stale/invalid DRAFT prerequisites.

After implementation, root reran the following **11 focused source/model checks** on Node `v18.19.1`; every command exited 0:

1. `services/api/scripts/v4-observation-draft-activation-revalidation.test.mjs`
2. `services/api/scripts/v4-observation-metadata-status-separation.test.mjs`
3. `services/api/scripts/v2-admin-clinical-metrics-ui-smoke.mjs`
4. `services/api/scripts/v4-patient-home-chart-failed-snapshot-smoke.mjs`
5. `services/api/scripts/v4-patient-home-chart-snapshot-loading-smoke.mjs`
6. `services/api/scripts/v4-patient-home-chart-error-isolation-smoke.mjs`
7. `services/api/scripts/v4-patient-home-metric-intent-smoke.mjs`
8. `services/api/scripts/v4-patient-home-measurement-ownership-smoke.mjs`
9. `services/api/scripts/v4-patient-home-load-ownership-smoke.mjs`
10. `services/api/scripts/v4-patient-home-visit-load-state-smoke.mjs`
11. `services/api/scripts/v4-patient-home-visits-empty-state-smoke.mjs`

The draft test exercises the actual bounded TypeScript method body through Node's VM, with stubbed transaction and audit collaborators; negative cases assert zero writes before failure, while the success path verifies retirement → activation → audit. It includes malformed JSON, inactive/missing units and parent, dimension mismatch, exactly 20 allowed codes, 21 distinct-code rejection and recovery after unit reactivation. This does **not** constitute running compiled Nest/Prisma, database transactions or concurrent PostgreSQL tests. Patient checks validate source contracts, not rendered Flutter widgets.

## Independent reviews

- Eighth-wave API status contract: independent review PASS; targeted in-memory guard-removal mutations made the new regression fail.
- Eighth-wave chart state: independent review PASS; no blocking behavior mismatch found in source.
- Eighth-wave aggregate review at `51e14cd`: PASS for isolated candidate; NO-GO for deployment pending runtime/UAT.
- Draft activation design and implementation: independent review PASS after adding missing 21-code and reactivation tests; no blocking production finding.

## Permissions, data and environments

No push, merge, release, deployment, schema migration, production/V3 data modification, dependency install or live API/DB operation was performed. The following three pre-existing user-modified paths were deliberately excluded from all staging and commits and their contents were not inspected:

- `.ci/v4-adm02-unit-status-contract.test.mjs`
- `.ci/v4-negative-regression-matrix-contract.test.mjs`
- `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

The new work does not modify environment files. Node 22 compilation, Flutter/Dart analysis, widget tests, authenticated UAT and Nest/Prisma integration are **NOT_RUN** on the available host.

## Open release blockers and recommended next gates

1. **Concurrent unit deactivation versus draft activation** remains unproven. The source now rejects a unit deactivated *before* publication begins, but `setUnitActive` has a separate read/check/write path; real PostgreSQL concurrency and transaction coordination tests are needed before claiming race safety.
2. Run Node 22 build/type checks and Dart/Flutter analysis/widgets in an authorized supported environment. Exercise the patient chart's first load, refresh failure, empty, pending and history retry states visually.
3. Authenticated Admin UAT should confirm metadata edits, strictly typed status toggles, stale-draft rejection, unit reactivation/retry, and unchanged published-version behavior. Record observed PASS/FAIL in the existing UAT ledger only through its authorized workflow.
4. Keep the candidate unreleased until independent whole-wave review and supported-runtime UAT are complete.
