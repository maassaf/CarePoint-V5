# CarePoint V4 Patient Explicit Metric Intent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute task-by-task.

**Goal:** A late successful measurement write must not override a newer explicit chart metric selection, while preserving save confirmation.

**Architecture:** Private chart user-selection revision counter captured before write await and compared after success; only the recorded-metric UI refresh is conditional.

**Tech Stack:** Dart/Flutter source and focused Node18 source-only guard.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-metric-intent-design.md`

## Global Constraints

- Existing isolated candidate worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch candidate; NetCTC Git identity.
- VPS exclusively via VPS SSH Gateway `vps-limited`; no direct SSH, installs, push/merge/deploy, V3/main/`.env` or live write.
- Never read/edit three dirty paths `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`; no denied workflows/admin auth smoke.
- Preserve API write, validation, success/error toast, metric history ownership, navigation and chart rendering. Flutter/widget/authenticated UAT NOT_RUN.

## Review Focus

1. No newer explicit selection: post-save recorded-metric selection and history reload remain as before.
2. User chooses B while A save pending: late A completion must preserve B but still report saved.
3. A→B→A while write pending: revision identifies the newer choice despite equal code; skip late forced refresh.
4. API error: existing failure toast, no automatic metric changes; unmounted continuation has no state updates.
5. Existing chart history generation and appointment/navigation remain unchanged.

---

### Task 1: Guard recorded-metric UI refresh by explicit choice revision

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` (new state integer, metric dropdown onChanged, record success only).
- Create: `services/api/scripts/v4-patient-home-metric-intent-smoke.mjs` (source-only RED→GREEN guard).

- [ ] **RED:** Create focused source guard requiring new explicit-choice revision field, increment only in dropdown callback, snapshot immediately before write await, success selection/history guarded by matching snapshot, and success snackbar independent of guard. Run before Dart edit; confirm targeted failure.
- [ ] **GREEN:** Implement minimal revision policy in Dart; keep payload/error/confirmation semantics. Run new guard until PASS.
- [ ] **Regression:** Rerun existing `v4-patient-home-measurement-ownership-smoke.mjs`, `v4-patient-home-load-ownership-smoke.mjs`, `v4-patient-home-visit-load-state-smoke.mjs`, `v4-patient-home-visits-empty-state-smoke.mjs`, `v2-patient-appointment-continuity-ui-smoke.mjs` and scoped diff check.
- [ ] **Commit:** Exact Dart+smoke file only, NetCTC identity, original 3 dirty paths untouched, no Flutter claims.
