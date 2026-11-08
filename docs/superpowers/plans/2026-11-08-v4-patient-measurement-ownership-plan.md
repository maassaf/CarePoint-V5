# CarePoint V4 Patient Measurement Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task.

**Goal:** Prevent stale observation-history responses and completion handlers from updating the active Patient Home metric chart/error/busy state.

**Architecture:** Dedicated history request generation, captured parent dashboard load generation and selected metric code; invalidate chart state at dashboard refresh and history start.

**Tech Stack:** Flutter/Dart, Node18 focused source-only guards.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-measurement-ownership-design.md`

## Global Constraints

- Existing isolated candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, NetCTC identity, no V3/main or live services.
- VPS only through VPS SSH Gateway `vps-limited`; no direct SSH, install, push, merge, deploy, `.env`.
- Preserve without reading/editing the original dirty paths `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`; no denied workflows/smokes.
- Limit to chart history and refresh-start chart invalidation; don't change record API/selection policy, appointment gating or metric filtering.
- No Flutter available, so source-only checks do not certify runtime/widget UAT.

## Review Focus

1. Same-code A1/A2 and A→B→A inversions cannot restore older history/error/busy.
2. Dashboard refresh invalidates prior chart immediately and settles busy even if latest catalog fails or has no metric.
3. Old history rejection during new request doesn't overwrite message or stop new spinner.
4. New metric's failed history leaves empty graph, never old values under new units.
5. Record-success history retry and disposal preserve existing semantics.

---

### Task 1: Enforce active chart history ownership

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` (state field, `_load` entry chart reset, `_loadMeasurements` only).
- Create: `services/api/scripts/v4-patient-home-measurement-ownership-smoke.mjs` (focused source-only checks).

- [ ] **RED:** Add focused Node18 source contract that fails on existing history code: separate generation declaration/increment, early metric/mount guard, capture `_loadGeneration`, all three async ownership checks, reset chart busy/data on dashboard refresh and history start, and preserved API calls/navigation.
- [ ] **GREEN:** Implement smallest Dart change matching design, with no full widget/record workflow rewrite. Guard stale catch/finally independently.
- [ ] **Regression:** Run new smoke plus `v4-patient-home-load-ownership-smoke.mjs`, `v4-patient-home-visit-load-state-smoke.mjs`, `v4-patient-home-visits-empty-state-smoke.mjs`, `v2-patient-appointment-continuity-ui-smoke.mjs`.
- [ ] **Commit:** Scoped whitespace diff, original dirty file status and NetCTC identity; commit exact Dart and smoke file. Report red/green evidence and Flutter/visual UAT NOT_RUN.
