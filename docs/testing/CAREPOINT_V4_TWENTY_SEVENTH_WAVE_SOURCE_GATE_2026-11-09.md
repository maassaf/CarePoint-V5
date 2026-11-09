# CarePoint V4 — Twenty-Seventh Wave Source Gate

**Date:** 2026-11-09

**Environment:** isolated candidate at `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`

**Branch:** `candidate/v4-ci-admin-otp-catalog-20261107`

**Baseline:** `c6cb1be`

**Patient correction:** `bcd0415` (`fix(patient): distinguish medication reminder loading and unavailable states`)
**Scope:** source-only evidence, NOT a Flutter build, integrated runtime test, authenticated UAT, or deployment approval.

## 1. Implemented and reviewed

Patient Home medication-reminder card now distinguishes unready-loading, unready-unavailable, ready-empty, and ready-populated snapshots. It reuses the existing atomic appointment/reminder/catalog readiness flag and preserves the existing strict enabled-reminder filter, count, first three times, and unconditional Manage medication reminders action. The same two new UI messages are present in English, Spanish, French, and Arabic. No changes were made to scheduling, application navigation, API, data schema, OTP policy, V3, or the separately loading vitals chart.

The implementation was test-first: an initial source-contract RED preceded the Dart edit. Independent review found four mutation false positives (premature readiness publication, removed generation increment, disabled Manage action, and a French translation hidden inside a block comment). Each was reproduced as failing acceptance evidence and corrected in the **test contract**, without expanding the Dart change. Final independent code review **APPROVED** the implementation, with non-blocking test-maintainability notes. Fourteen in-memory source mutations are now applied and rejected by the same contract.

**Exact committed paths:**

1. `apps/patient-mobile/lib/patient_home.dart`
2. `apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs`
3. `docs/superpowers/specs/2026-11-09-v4-r27-patient-medication-home-states.md`
4. `docs/superpowers/plans/2026-11-09-v4-r27-patient-medication-home-states.md`

## 2. Test gate

Run through the **VPS SSH Gateway** plugin against the isolated candidate, using Node **v18.19.1**:

```sh
node --test \
  apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs \
  apps/admin/scripts/v2-b6-governance-smoke.mjs \
  apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs \
  services/api/scripts/otp-registration-delivery-contract-smoke.mjs
```

**Observed:** exit `0`, **58 passed / 0 failed / 0 skipped**. This combines previous Admin/Patient/OTP source contracts and the new Patient medication contract. Scoped Git staged whitespace check returned exit `0` before commit. These assertions are source/extracted-logic tests; the JavaScript state table is expressly **not** executed Dart.

## 3. Independent parallel traces; not yet implementation gates

| Workstream | Evidence-based finding | R27 outcome / next action |
| --- | --- | --- |
| Admin governance old POST lifecycle | An obsolete action can still reach global 401 redirect or start a new reload after effect cleanup; R26 GET sequencing alone does not own the old POST. Production callsites seen were fixed-scope, so retained-instance scope switching is not claimed as a demonstrated user workflow. | Read-only trace, proposed separate action-lifecycle owner, deferred-response RED/GREEN plan, and independent conditional design review. **No code change; tests NOT_RUN.** Confirm effect timing and `working` lock semantics before implementation. |
| Admin credential rejection/archive | When the matching provider is **missing**, rejection can skip document archiving yet continue to reject the application. When a provider exists with the **wrong class**, the missing class guard can allow archive/provider writes. Normal registration is intended to create matching linkage transactionally; neither edge case is a reproduced normal-user incident. | Read-only source trace plus fail-closed negative-test plan. Node18 extracted-method mocks are not Nest/Postgres transaction verification. **No code change; tests NOT_RUN.** |
| Patient family member add | Source currently has pending/success messages, retained-input failure retry, member listing, and switching. No current missing-confirmation defect reproduced. Current operation links an *existing patient* rather than creating a new patient account. | **No speculative fix.** Need runtime reproduction or product clarification on create-vs-link semantics before modifying. |
| Medication data response tolerance | The existing helper can normalize malformed successful reminder payloads into empty lists; the readiness flag denotes accepted processing, not strict schema validity. | Explicitly out of scope for the narrow display correction. Consider separately if malformed-response guarantees are required. |

## 4. Blockers and release evidence

- **Flutter/Dart analyzer, build and widget tests:** NOT_RUN; compatible toolchain unavailable in this candidate environment.
- **Actual Patient navigation, responsive UI, translations/RTL, and accessibility UAT:** NOT_RUN.
- **Authenticated Admin POST lifecycle browser reproduction and real credential transaction rollback:** NOT_RUN.
- **Node 22 / full Next/Nest build or end-to-end deployment tests:** NOT_RUN; current host Node 18 is below the declared application engine requirement.
- **CarePoint V4 52/52 live UAT revalidation and `PRIMARY_READY`:** NOT_ESTABLISHED by this source-only wave. Do not convert the 58 source checks into the separate 52-case UAT tally.
- **V3 and existing VPS deployments:** intentionally unchanged; no push, merge, deployment, Docker, database, migration, seed, or environment modification.

The following three pre-existing user-owned dirty paths were **not opened, changed, staged, or committed**:

- `.ci/v4-adm02-unit-status-contract.test.mjs`
- `.ci/v4-negative-regression-matrix-contract.test.mjs`
- `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

## 5. Recommended next wave

1. Design-check then implement Admin old-action POST ownership with a deferred-response test harness (`docs/superpowers/plans/2026-11-09-v4-r28-admin-deferred-post-lifecycle.md`); preserve valid current 401, manual same-scope refresh and R26 GET generation semantics, and avoid claiming a scope-toggle user flow not evidenced in production.
2. Pin backend reject-with-missing-provider/class-mismatch behavior with independent negative tests (`docs/superpowers/plans/2026-11-09-v4-r28-provider-archive-negative-gate.md`) before touching archival transaction flow; execute real service/Postgres tests only in an approved isolated compatible runtime.
3. Keep the family add workflow unchanged until user intent (link existing person vs create dependent profile) or a reproducible UAT failure is available.
4. On compatible tooling, perform Flutter analyzer/build and authenticated visual UAT for the new reminder messages in all four languages (including Arabic RTL), then update the separate live UAT ledger.

**Source gate decision:** **PASS for the bounded Patient Home source change; release gate remains OPEN / NOT_READY.**
