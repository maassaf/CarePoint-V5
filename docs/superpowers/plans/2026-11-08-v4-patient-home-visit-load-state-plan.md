# Patient Home Appointment Snapshot State Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent a failed or pending Home load from being displayed as no upcoming appointment.

**Architecture:** Add a separate boolean indicating whether the main appointment snapshot was successfully applied. Reset it at load start and set it true only inside the successful result application. The reminder renders loading/unavailable wording before choosing populated/empty visit content, preserving the existing action.

**Tech Stack:** Flutter/Dart widget; standalone Node18 read-only source-contract test.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-patient-home-visit-load-state-design.md`

## Global Constraints

- Work only in linked isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, using exclusively VPS SSH Gateway plugin node `vps-limited`.
- Do not read or edit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or `.github/workflows/v4-test.yml`.
- Preserve V3, services, main, unrelated changes and existing Open Visits action. No push/merge/deploy/npm install, no `.env`; author/committer `NetCTC <netctc@gmail.com>`.
- Flutter/widget/network UAT NOT_RUN on current VPS. Node18 source contract must be explicitly labeled limited.

## Review Focus

- Pending and first-load failure must not display `noUpcomingVisit`.
- Success with no future visits must display `noUpcomingVisit` and Open Visits once.
- Success with future visit must retain details and button without duplication.
- Medication/catalog failure must not masquerade as empty appointments.
- Observation-history failure after initial success must not invalidate the appointment snapshot; retry should reset pending status.

---

### Task 1: Guard empty-visit assertion by successful snapshot

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` in `_PatientHomeDashboardState`, `_load`, `_visitReminderCard`, and four `patientHomeText` locale maps.
- Create: `services/api/scripts/v4-patient-home-visit-load-state-smoke.mjs`.

**Interfaces:**
- Consumes: existing `loading`, `error`, `_nextAppointment`, `_load`, `t`, `widget.onOpenVisits`, `patientHomeText`.
- Produces: a private `bool _appointmentSnapshotReady` (initial false), reset in the same `setState` as `loading = true`, true only after all main successful result assignments; two new localized visit loading/unavailable keys.

- [ ] **Step 1: Write narrow failing guard.** Test the real source structure so the current default-empty branch fails; require new readiness gating and state transitions, all four locale messages, and exactly one unchanged unconditional Open Visits action. Clearly mark this as source-only, not Flutter behavior.
- [ ] **Step 2: Run RED.** `node services/api/scripts/v4-patient-home-visit-load-state-smoke.mjs` must fail for missing readiness behavior, not a syntax error.
- [ ] **Step 3: Implement minimal Dart change.** Initialize `_appointmentSnapshotReady` false. Reset it in the same initial `setState` as `loading = true`; set it true in the successful `setState` after all main-response decoding and assignments. In visit card check readiness **before both** the populated and null-visit branches: render a loading translation when not ready and `loading` true, unavailable translation when not ready after failure, otherwise unchanged `visit==null` or populated details. Add EN/ES/FR/AR translations with clear meaning. Do not use the shared `error` as readiness gate or clear readiness from a later observation-history catch; keep existing CTA after conditional content.
- [ ] **Step 4: Run GREEN and adjacent safe checks.** Rerun standalone guard and pre-existing appointment continuity/Home source checks (only after inspecting side effects), `git diff --check` on task paths. Report Flutter/widget/error timing NOT_RUN.
- [ ] **Step 5: Commit only two authorized paths** as NetCTC; independent task review follows before other implementation tasks.
