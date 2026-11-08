# CarePoint V4 Patient Chart Error Isolation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development; only one implementer in the shared isolated worktree, then an independent reviewer.

**Goal:** Separate current measurement-history failures from dashboard errors, prevent misleading empty history, enable chart-only retry and preserve async ownership.

**Architecture:** `chartError` local to chart state, accepted-request clear, owner-guarded failure, reset on dashboard load and chart-level failure branch; no API change.

**Stack:** Flutter/Dart component, Node18 source-only structural smokes; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-chart-error-isolation-design.md`

## Global constraints

- Existing linked isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107` and expected base `430ec84` (before design commit).
- VPS only via VPS SSH Gateway node `vps-limited`; never old Gateway/direct SSH. No installations, service/container access, deploy, push, merge, V3/main, `.env`, backend APIs, live UAT.
- Preserve and do not read/edit/stage `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`; don't access denied workflow/auth smoke files. Their content hashes are intentionally unavailable.
- Node22 and Flutter/Dart are unavailable on VPS; Docker inventory permission denied and 12 GiB disk free. Unsupported-runtime UAT is NOT_RUN. Do not seek alternate privileged access.

## Task 1: Chart error state and source regression

**Exact paths**:
- Modify `apps/patient-mobile/lib/patient_home.dart`.
- Modify `services/api/scripts/v4-patient-home-measurement-ownership-smoke.mjs` (preserve original claims, update obsolete shared-error asserts).
- Create `services/api/scripts/v4-patient-home-chart-error-isolation-smoke.mjs` (separate RED→GREEN source/model contract).

**RED first**:

1. Verify expected branch/HEAD, target cleanliness and source baseline. New Node smoke fails on absent chartError and checks dashboard-vs-history separation, accepted load/start reset, all four owner terms, local failure branch before empty, retry current metric only, no shared-error writes in history, and preserved public UI/API interactions. Capture failing command/output, without modifying production code.

**GREEN next**:

2. Add `chartError` nullable state, clear it in `_load` and accepted `_loadMeasurements`, owned failure assigns `chartError` only. Preserve dashboard `error`, existing `setState` count/ownership, metric intent generation, record payload. Render chart failure (error message plus chart-only retry icon) after spinner before `noMeasurements`. Use current selectedMetric null-safe. No new imports/packages/translation keys.
3. Update old ownership source smoke assert to require history `chartError = null` on accepted start, history owned catch to chartError, dashboard reset clearing both. Keep ownership predicate exact and all original flow assertions. Ensure no test edit weakens unrelated claims.

**Verify and commit**:

4. Run new smoke, existing measurement ownership, explicit metric intent, load ownership, visit load readiness, visits empty-state and PAT-138/PAT-139 appointment continuity smokes; all should exit0. Run scoped `git diff --check`, inspect scoped stage, then NetCTC commit exactly three files. Leave original dirty paths untouched.
5. Report RED/GREEN, commit SHA, paths, tests, rejected options, unsupported runtime limits, no deployment. Independent task review and final root source-only revalidation required before declaring this slice candidate-ready.
