# R27 Patient Home Medication Status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Patient Home medication reminder status truthful during dashboard loading/failure without altering successful reminder content or Schedule navigation.

**Architecture:** The existing atomic dashboard readiness signal controls a three-way card branch: pending/unavailable, ready-empty, ready-populated. Add two localized messages per language and one Node18 dependency-free source/regression contract with source-local mutation checks; keep all APIs and navigation unchanged.

**Tech Stack:** Flutter/Dart source, existing `patientHomeText` EN/ES/FR/AR map; Node18 built-in `node:test`/`node:fs`/`node:assert` for offline source contract.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-r27-patient-medication-home-states.md`

## Global Constraints

- Existing isolated candidate worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, baseline `c6cb1be`. Use exclusively VPS SSH Gateway plugin node `vps-limited` for remote work, never direct SSH/another Gateway.
- Modify only `apps/patient-mobile/lib/patient_home.dart`; create only `apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs` plus this spec/plan. Do not touch `main.dart`, APIs, other apps, shared packages or scheduling.
- Do not open, change, stage or commit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, or `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` (pre-existing user changes).
- No `.env`, secrets, database, Flutter/Dart installation, npm packages, Docker, live app/API, V3, push, merge or deploy. The Node18 checks are source-level only; Flutter UAT NOT_RUN.

## Review Focus

1. Initial `reminders=[]` while loading: no successful-empty text; localized loading state instead.
2. Atomic dashboard failure and refresh after previous success: unavailable state rather than false empty or stale count; Manage CTA remains.
3. Snapshot ready empty versus enabled reminders: retain no-active text or count/up-to-three times correctly, even while chart history loads/fails.
4. Full EN/ES/FR/AR key coverage and no accidental English fallback or CTA/locale/session navigation loss.
5. No reordering of Home/Find Care/Schedule or changes to load generation/mounted guards; source extraction/mutation tests must discriminate real branch order.

---

### Task 1: Medication Card Readiness Presentation

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` (`_medicationReminderCard` and existing localization maps only).
- Create: `apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs`.
- Retest unchanged: `apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`, `apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs`.

**Interfaces:**
- Consumes: `_appointmentSnapshotReady`, `loading`, `reminders`, `t(key)`, `patientHomeText`, `PatientMedicationRemindersPage` and `Navigator.push(...).then((_) => _load())`.
- Produces: no new API/export; two localized message keys `medicationRemindersLoading`, `medicationRemindersUnavailable` for each locale.

- [ ] **Step 1: Write failing test** that uniquely extracts the actual medication card and localization map, asserts readiness-before-empty branch and both localized keys in all four maps, preserved enabled count/time and unconditional Manage CTA. **Acceptance requires all eight categories** of the independent R27 Patient preflight: (1) genuine RED, (2) atomic `_load` reset/guard/commit ordering, (3) *single mutually exclusive* `if`/`else if`/`else` card chain, (4) existing enabled rows, times, CTA, locale/session/navigation, (5) nonempty/distinct keys exactly once *per* locale map, (6) explicitly labeled JS state-table for pending/failure/ready/refresh/out-of-order and chart-loading independence, (7) real source-mutation probes rejecting bypass, separate second `if`, reversed branch order, loading-only/chart-only gating, broken lifecycle assignment, missing one translation, or CTA gating, and (8) recorded exact RED/GREEN exit codes and existing scripts. Each mutation probe must first prove it actually mutated the source and must fail the *same* source contract. Avoid claiming runtime Dart execution.
- [ ] **Step 2: Run RED** `node --test apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs` against current source; expect failure specifically for missing readiness-first presentation/keys, not harness parse errors.
- [ ] **Step 3: Implement minimal Dart change** in the card: if snapshot not ready, render `Text(t(loading ? 'medicationRemindersLoading' : 'medicationRemindersUnavailable'))`; else preserve existing empty/list branches. Add exact EN/ES/FR/AR strings, no other logic edits. Do not gate Manage CTA. New status `Text` must wrap without a `maxLines`/ellipsis restriction. Canonical localization names are those from the R27 spec (not the illustrative older preflight draft names).
- [ ] **Step 4: Run GREEN** new script plus both existing Patient scripts, check no changed navigation, `git diff --check` scoped files and exact status. No Flutter runtime/toolchain claim.
- [ ] **Step 5: Independent review** for spec and code quality. Root alone stages/commits exact files and documents candidate-only status after independent review; no worker stages or commits.

## Handoff

Use previously authorized subagent-driven workflow with a fresh implementer and independent reviewer. Provisional localized copy is reversible and must undergo later Flutter visual/RTL/language UAT before release.
