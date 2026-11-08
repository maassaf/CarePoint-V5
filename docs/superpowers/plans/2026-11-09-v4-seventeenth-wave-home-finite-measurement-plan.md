# Patient Home Finite Measurement Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep Add Measurement open with localized validation when the input parses to a non-finite Dart double.

**Architecture:** Add `!value.isFinite` to the existing Save callback's early-rejection condition. Test against the actual Dart source through a dependency-free, bounded Node 18 source-contract harness, without replacing Flutter integration tests.

**Tech Stack:** Flutter/Dart production source; Node 18 built-in `node:test`, `node:assert/strict`, `node:fs` regression harness.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-seventeenth-wave-home-finite-measurement-design.md`

## Global Constraints

- Modify only `apps/patient-mobile/lib/patient_home.dart` and create only `apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs`.
- VPS via installed VPS SSH Gateway node `vps-limited`, candidate directory `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`; no direct SSH.
- Never read `.ci` contents, `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, secrets or `.env`.
- No dependencies, Docker, sudo, DB/live requests, Flutter/Dart if unavailable, push, merge or deployment.
- Do not stage/commit as implementer; root performs exact-path staging after independent review.

## Review Focus

1. `NaN`, `Infinity`, `-Infinity` cannot pass the dialog's Save validation.
2. Existing `invalidMeasurement` error and `return` remain before success pop.
3. Finite values retain the original save/selection flow and no new range rules appear.
4. Cancellation still returns without recording and controls are disposed as before.
5. Focused Node source test does not claim Flutter runtime, backend persistence, authenticated UAT or PHI safety.

---

### Task 1: Guard non-finite Home measurement input

**Files:**
- Create: `apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs`
- Modify: `apps/patient-mobile/lib/patient_home.dart` (Save callback near line 605)

**Interfaces:** Existing `double.tryParse(valueController.text.trim())` returns `double?`; `double.isFinite` supplies a boolean. Existing `setLocal(() => validation = t('invalidMeasurement'))` and `Navigator.pop(dialogContext, true)` remain unchanged.

- [ ] **Step 1: Test-first source capture.** Extract the actual Add Measurement Save `onPressed` body from Dart using a bounded, balanced scanner anchored to `double.tryParse(valueController.text.trim())`; fail closed if extraction is ambiguous. Assert the null-or-nonfinite guard, localized error, early return before successful `Navigator.pop`. Assert unchanged post-acceptance recorded fields `code`, `value`, `unitCode`, `observedAt` and glucose context (source contract only). Do not handwrite an alternative implementation and call it coverage.
- [ ] **Step 2: RED.** Run `node --test apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs` against unmodified Dart. Record the specific missing-`isFinite` failure; syntax/extraction error is not a valid RED.
- [ ] **Step 3: Minimal edit.** Change precisely the Save branch condition from `value == null || unitCode.isEmpty || metricCode.isEmpty` to `value == null || !value.isFinite || unitCode.isEmpty || metricCode.isEmpty`. Preserve all other code.
- [ ] **Step 4: GREEN.** Run the focused Node test, `node --check` on its JS source, and a targeted static negative mutation in-memory removing `!value.isFinite` that must fail. Run the prior clean Patient quick-action source contract (`apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`). Check exact-file diff and whitespace, untracked-file whitespace separately.
- [ ] **Step 5: Independent review.** Root compares test's proof against source, verifies only the two authorized task paths changed, dispatches independent scoped spec/security review, stages only those paths after APPROVE and commits. Record Node18 source-only limitations; keep Flutter/authenticated UAT pending.
