# V4 Patient Home Refresh Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this plan task-by-task.

**Goal:** Make Patient Home dashboard refreshes latest-started-request-wins for appointment snapshot and overall loading/error status.

**Architecture:** Local monotonically increasing generation checked on every async commit boundary in `_load()`. Existing API and UI composition unchanged.

**Tech Stack:** Dart Flutter widget and source-only Node ESM guard (Node18; Flutter not available).

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-home-load-ownership-design.md`

## Global Constraints

- Isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch candidate only, NetCTC identity.
- Use only VPS SSH Gateway `vps-limited` for VPS; no direct SSH, install, push, merge, deploy or main/V3 changes.
- Do not read/edit three pre-existing dirty files `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` or denied tests/workflows.
- No Flutter assertions as PASS without Flutter runtime; check source-only and mark limitations explicitly.

## Review Focus

1. Older success after newer success cannot overwrite appointment rows or snapshot readiness.
2. Older completion during newer pending cannot clear latest loading state.
3. Older rejection during newer pending cannot put stale error on screen.
4. Current request can succeed, empty, or fail with expected existing UI gate.
5. Disposal prevents post-unmount commits and navigation action stays unconditional.

---

### Task 1: Guard dashboard load commits with generation identity

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` in `_PatientHomeDashboardState` and `_load()` only.
- Create: `services/api/scripts/v4-patient-home-load-ownership-smoke.mjs` source-only focused guard.

**Interfaces:** Private `int _loadGeneration`; `_load()` signature unchanged.

- [ ] **Step 1 — RED:** Add source-only guard asserting generation declaration, increment at load start, current-generation check before success `setState`, current checks in catch/finally, and original snapshot readiness/Visits behavior. Run against unmodified source to see a targeted failing assertion.
- [ ] **Step 2 — GREEN:** Implement only the private generation and current-state guards in `_load`, preserving other behavior. Run new guard until PASS.
- [ ] **Step 3 — Verify:** Re-run existing Patient Home visit-load and empty-state smoke checks plus appointment-continuity UI source check. Do not read restricted contract files.
- [ ] **Step 4 — Commit:** Confirm scoped diff whitespace and existing dirty paths intact; commit only new script and Dart source as NetCTC. Explicitly report that Node model/source checks do not substitute Flutter runtime/widget/UAT.
