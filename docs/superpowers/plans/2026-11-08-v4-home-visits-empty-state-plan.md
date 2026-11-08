# Patient Home Visits Empty-State Shortcut Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the existing Open Visits action available whether a future appointment exists or not.

**Architecture:** Preserve the current visit reminder card and make only its existing CTA unconditional inside the card's Column children. Keep appointment details conditional and navigation unchanged; add a focused standalone regression guard because Flutter tooling is absent on the VPS.

**Tech Stack:** Flutter/Dart production widget; Node 18 standard library for a limited source contract.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-home-visits-empty-state-design.md`

## Global Constraints

- Only worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107` on the candidate branch; VPS access exclusively via VPS SSH Gateway node `vps-limited`.
- Preserve V3, deployed services, API, Git remotes, main, unrelated changes, protected workflows and release ledger.
- Git author and committer: `NetCTC <netctc@gmail.com>`; no push, merge, deploy, or dependency installation.
- Do not read or edit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or `.github/workflows/v4-test.yml`.
- No `.env`; code and docs in English.
- Node 18 standalone smoke is not a Flutter widget/render/click UAT; mark Flutter testing NOT_RUN.

## Review Focus

- No future appointment: `openVisits` action remains visible and the empty-state text remains.
- Future appointment: name/provider/date and only one action remain.
- All historical/cancelled visits: callback still reaches Visits tab even though `_nextAppointment` is null.
- Action uses existing localization and `widget.onOpenVisits`, not a replacement navigation path.
- During loading/error, the unconditional action is present; no accidental duplicated button.

---

### Task 1: Patient Home empty-state Visits action

**Files:**
- Modify: `apps/patient-mobile/lib/patient_home.dart` in `_visitReminderCard`.
- Create: `services/api/scripts/v4-patient-home-visits-empty-state-smoke.mjs` as a focused, standalone, dependency-free structural regression check.

**Interfaces:**
- Consumes: `_nextAppointment`, existing `t('noUpcomingVisit')`, `widget.onOpenVisits`, `t('openVisits')`.
- Produces: exactly one CTA following conditional appointment details; no new public interface.

- [ ] **Step 1: Write the failing regression guard.** Assert against the actual Dart card body that the `else ...[` content ends **before** the existing `OutlinedButton.icon`, while the existing `widget.onOpenVisits` and `t('openVisits')` are preserved. Document source-only limitations in test output/comment. Ensure it catches the current misplaced button.
- [ ] **Step 2: Run RED.** `node services/api/scripts/v4-patient-home-visits-empty-state-smoke.mjs` from repo root. Expected: a deliberate assertion failure because the CTA currently appears in the `else` spread.
- [ ] **Step 3: Implement minimum change.** Move the existing spacer and `OutlinedButton.icon` after `],` closing the conditional visit details. Do not duplicate, rename, or change behavior of the button.
- [ ] **Step 4: Run GREEN.** Same standalone smoke must pass. Also run safe related existing smokes only after reading them for effects; run `git diff --check` on new scope. Explicitly report Flutter/widget/navigation UAT NOT_RUN.
- [ ] **Step 5: Commit only task paths.** Commit as NetCTC on the isolated candidate branch. Preserve all pre-existing dirty paths verbatim.
