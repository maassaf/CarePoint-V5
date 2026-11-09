# CarePoint V4 — Twentieth-wave candidate source-gate report

**Date:** 2026-11-09

**Scope:** Isolated CarePoint V4 development candidate; not a release acceptance certificate.

**Source:** Direct task reports, independent task-review outcome and fresh post-commit Gateway regression outputs verified by the controller. All passing checks below are **source contracts**, not clinical/runtime UAT.

## Executive disposition

**GO for retaining the isolated candidate source change; NO-GO for production deployment or clinical/UAT closure.** The shared mobile login MFA input is now checked locally before the existing network submit path. This is a narrow safety/usability improvement, not a complete authentication or registration OTP certification. A separate proposal for more rigorous server registration OTP structural checks remains blocked by bounded-parser confidence; it was not weakened into an unreliable green test.

| Area | Result | Evidence / limitation |
| --- | --- | --- |
| Shared mobile MFA submission | **Implemented in candidate** | Commit `2fae39a` (`fix(mobile): validate shared MFA input before submit`): 15 Dart lines in `packages/mobile_core/lib/carepoint_auth.dart` and a new 150-line source smoke, `scripts/smoke-shared-mfa-input-guard.cjs`. |
| MFA input contract | **Source-pinned** | If a challenge is active, trim input, require exactly six ASCII digits, and report a locale-specific error in EN/AR/FR/ES before setting busy or calling the API; duplicate in-flight submit returns early. Non-challenge password login is not given a six-digit requirement. |
| TDD proof | **RED → GREEN** | Before Dart edit, same smoke produced **3 pass / 5 intentionally failing** assertions; after edit, **8/8 PASS**. Root independently reran **8/8 PASS** before and after commit. This is Node 18 source verification, **not Dart/Flutter execution**. |
| Independent review | **Approved with minor reservation** | Task review found the implementation specification-compliant and quality-acceptable, zero critical/important findings. Minor issue: smoke's exact-formatted source checks may require maintenance after a harmless Dart refactor. |
| Server registration OTP baseline | **6/6 source checks PASS** | Existing delivery-mode contract passed six cases. Production/display safety has source-policy evidence; no claim about real SMS transport, deployment configuration, or production binaries. |
| New stronger server OTP response test | **BLOCKED, deferred** | The implementer could not confidently identify all class-owned TypeScript method bodies and return/spread contributors with a bounded lexical scanner. No file was created or committed; do not treat the existing sixth broad regex as an exclusivity proof. |
| Registration OTP UI flow | **Partial source inspection only** | The five scoped Flutter sources connect display-mode `testOtp` to conditional output in a shared registration dialog and show four app entry points using the shared login gate. A follow-up confirmed the registration button calls the dialog, but an additional enclosing class/build read was **rejected by access review**. No bypass or claim of full runtime reachability. |
| Existing V3/other services | **Not modified by this wave** | Work occurred in the V4 candidate worktree. No push, merge, deployment, database mutation, environment/config change, or VPS service operation. |

## Code review and security boundaries

The production modification is intentionally scoped to shared `CarePointLoginGate` handling: `if (busy) return` precedes dispatch; while `challengeId != null`, `mfa.text.trim()` is validated by length and `RegExp(r'^[0-9]{6}$')`. Failure sets the existing error UI using `_mfaInputFormatError(widget.locale)` and returns without calling `completeMfa`. The existing MFA API route, server TOTP algorithm, registration OTP flow, and non-MFA password request dispatch were not changed.

The new smoke verifies source ownership/ordering, active challenge versus password path, four localized messages, shared keyboard/button affordances, API transport, and supplemental input vectors. Its synthetic vectors are explicitly **mirrored test logic, not Dart execution**. Source-string checks are not a replacement for compiled or device tests. The production helper's translations need native-language review.

The separate server OTP proposal requires structural evidence that the policy call feeds the registration response, every OTP-bearing return and spread is gated, and production display is rejected. The current six-case smoke does not prove all of those properties. The task's fail-closed decision protects test integrity and leaves a documented gap.

## Verification ledger

| Check | Status | Notes |
| --- | --- | --- |
| Exact two-path commit `2fae39a` | **Recorded** | Controller confirmed only the intended Dart and new smoke paths were included. |
| `node --check` for new CJS smoke | **PASS** | Node 18 syntax verification; independent executor and controller precommit evidence. |
| `node --test scripts/smoke-shared-mfa-input-guard.cjs` | **8/8 PASS** | Source-level only; controller independently reran before committing. |
| Existing `otp-registration-delivery-contract-smoke.mjs` | **6/6 PASS** | Baseline source contract; stronger structural check deferred. |
| Fresh post-commit Admin IAM + audit + OTP source suite | **30/30 PASS** | Source-level contracts for Admin BFF security, audit export and OTP. Not authenticated UI tests. |
| Patient dependents source contracts | **49 PASS** | Source-contract assertions, not patient runtime/UAT confirmation. |
| PAT-133/134/135 source acceptance | **PASS** | Source-level acceptance smokes; no live app execution claimed. |
| Transport phases 5 and 6 source acceptance | **PASS** | Source-level acceptance smokes; no dispatch/telemetry runtime evidence claimed. |
| Exact authored-only `git diff --check` | **PASS** | Intended two-file change had no whitespace issue. A broader worktree diff check reported EOF whitespace in exactly the three pre-existing user-owned dirty paths; those files were not modified or cleaned. |
| Dart/Flutter analyze, compile, widget/device tests | **NOT RUN** | Dart/Flutter tooling absent in candidate environment. |
| Node 22 canonical CI, full build/dependency suite | **NOT RUN** | Available Node is 18.19.1; no package installation attempted. |
| Four-app MFA interaction, locale/RTL/accessibility and duplicate-submit integration | **NOT RUN** | Requires appropriate runtime/test devices and approved scope. |
| Authenticated clinical/visual UAT, including historical 52-case target | **NOT RUN THIS WAVE** | Do not convert source-check counts into live clinical PASS. |
| Release, push/merge, deployment and V3 cutover | **NOT PERFORMED** | Candidate-only work. |

Three pre-existing user-owned modified files—two `.ci` checks and the existing release-gate ledger—were left unstaged, unopened and unchanged by this wave. No `.env` or secrets were read or included.

## Prioritized next actions

1. **Candidate regression gate:** preserve the verified 8/8 MFA, 30/30 Admin, 49 dependents, PAT-133/134/135 and transport phase-5/6 source results; rerun on any future source changes and maintain a precise PASS/FAIL/NOT_RUN ledger without extrapolating to runtime readiness.
2. **Flutter-backed validation:** in a separately approved suitable environment, run analyzer/build/widget tests and real MFA challenge cases, including paste, whitespace, non-ASCII digits, IME, concurrent submissions, four locales and four application entry points.
3. **Server OTP parser decision:** secure an approved robust TypeScript parser/toolchain or narrow the contract around provably owned executable syntax, then write mutation-sensitive tests before claiming response exclusivity. Keep the six-case baseline.
4. **Registration UI structural proof:** seek explicit authorization for the previously rejected enclosing class/build section if stronger end-to-end source ownership is indispensable. Do not infer permission from previous excerpts.
5. **Release/UAT:** execute supported Node 22 CI, clinical/privacy/RBAC and facility-tenancy checks, authenticated visual evidence, and the complete live UAT ledger before any release decision. Revalidate V3 isolation and services during an eventual separate authorized deployment.

**Conclusion:** `2fae39a` is a review-approved candidate source increment. OTP server structural proof and real client/runtime and clinical gates remain open; **PRIMARY_READY, production-ready, and live 52/52 are not asserted**.
