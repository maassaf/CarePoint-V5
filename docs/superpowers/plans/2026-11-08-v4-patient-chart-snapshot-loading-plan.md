# CarePoint V4 Patient Home Chart Snapshot Readiness Implementation Plan

> **For agentic implementers:** follow superpowers:subagent-driven-development and test-driven-development; one implementer at a time in shared isolated worktree, then independent review.

**Goal:** Prevent premature false empty chart copy while the current dashboard snapshot is still loading.

**Architecture:** one presentation-only outer gate in the existing chart card, keyed by `loading && !_appointmentSnapshotReady`, separate from the history spinner and error; no data/API changes.

**Tech stack:** Flutter/Dart view; Node18 source-only contract guards. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-chart-snapshot-loading-design.md`

## Global constraints

- Linked isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107` and expected base `35d3cf1` before docs commit. Forgejo primary.
- VPS only via VPS SSH Gateway node `vps-limited`; no direct SSH/old Gateway, installs, containers, privilege escalation, live APIs, push/merge/deploy, V3/main changes, `.env`.
- Don't inspect, edit or stage three dirty user files `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`; no denied workflow/auth smoke.
- Node22/Flutter SDK not available to current VPS actor; authenticated widget/UAT tests remain NOT_RUN. Don't convert source smoke PASS into runtime PASS.

## Task 1 — Presentation-only chart snapshot loading gate

**Exact paths**:
- Modify `apps/patient-mobile/lib/patient_home.dart`.
- Create `services/api/scripts/v4-patient-home-chart-snapshot-loading-smoke.mjs`.

1. Preflight verify branch HEAD and exact clean target paths. Read current chart card, `_load()`/`_loadMeasurements()` and current six Patient Home source contracts. Preserve all existing data, error, retry and navigation semantics.
2. **RED:** Add a new source-only smoke requiring the current-main-snapshot pending gate before catalog empty, and inner history loading/error/empty precedence. Also check existing current-snapshot publication and owner-guarded `loading` finally, pull-to-refresh, Patient Visits, metric-intent and chart-error retry. Run on current source and record expected nonzero due missing gate.
3. **GREEN:** Modify only `_vitalsChartCard` outer `if` chain to insert `if (loading && !_appointmentSnapshotReady)` with a 170px chart-local spinner, then `else if (catalog.isEmpty)` and otherwise the original body. Do not modify `_load`, `_loadMeasurements`, fields or other cards. No translation changes. User's choice is temporarily unavailable only while the snapshot is unresolved.
4. Run new smoke + seven existing clean Patient scripts (`chart-error-isolation`, `measurement-ownership`, `metric-intent`, `load-ownership`, `visit-load-state`, `visits-empty-state`, `v2-patient-appointment-continuity-ui`) with all exit0. Check scoped `git diff --check`, inspect exact staged paths, commit those two files as NetCTC; no unscoped diff that reports user dirty metadata.
5. Write English report containing RED/GREEN, commit, exact files, visible behavior, inherited post-failure false empty caveat, Flutter/Dart/Node22 NOT_RUN, exact original dirty status names preserved (status-only), no deployment. Independent review and root fresh verification before handoff.
