# CarePoint V4 Admin Single-Flight Mutation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute task-by-task.

**Goal:** Serialize master-data mutations and temporarily freeze draft editing so stale save continuations cannot erase later input or publish stale errors.

**Architecture:** Persistent synchronous mutation lock ref plus pending state for UI; guarded success/error completion; consistent with existing `load` ownership and four-locale copy.

**Tech Stack:** React/Next TSX, Node18 source-only regression guard; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-mutation-singleflight-design.md`

## Global Constraints

- Existing linked isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, author/committer NetCTC.
- VPS only through VPS SSH Gateway node `vps-limited`, no direct SSH, package install, push, merge, deploy, V3/main, live API, `.env`.
- Never read/edit three dirty paths `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or denied workflow/admin auth smoke.
- Keep existing request/auth redirect, validation, API payload, `load` generation, and catalog response validator unchanged. Node22/React/browser UAT NOT_RUN.

## Review Focus

1. Two same-tick Save calls send exactly one mutation; save/toggle and cross-catalog overlap are also rejected.
2. Invalid labels and cancelled deactivate leave lock free.
3. New draft/Edit/Cancel cannot occur while pending; failed mutation restores editable original draft and visible error.
4. Lock remains held across save success until refresh settles; release also occurs for errors.
5. Unmount/Strict Mode lifecycle invalidates outdated completion before editor reset, refresh and feedback; no new post-unmount load.

---

### Task 1: Shared mutation single-flight and pending editor freeze

**Files:**
- Modify: `apps/admin/app/master-data/page.tsx` (mutation ref/state and lifecycle, three mutation handlers, localized pending UI).
- Modify: `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs` (preserve previous validation/refresh guard, allow guarded mutation catch shape).
- Create: `apps/admin/scripts/v4-master-data-mutation-singleflight-smoke.mjs` (new source-only RED→GREEN contract).

- [ ] **RED:** Add new source-only guard that initially fails on missing synchronous mutation lock; assert shared acquisition across all three handlers before first await, release in finally, validation/confirm before acquisition, completion lifecycle guard and UI edit freeze. Run against original source and record expected failure.
- [ ] **GREEN:** Implement minimal ref lock, lifecycle ownership and pending state. Make both catalogs' editing/row-action controls inaccessible while pending; use localized saving text in EN/ES/FR/AR. Keep original payloads and semantics. Release lock on error and success after awaiting refresh.
- [ ] **Regression:** Update clean Saved-feedback smoke's exact handler match as needed without removing earlier obligations; run latest-refresh, save-feedback, catalog-label (34 real helper tests), admin layout and new mutation source contract. Do not claim React rendering/UAT.
- [ ] **Commit:** Verify exact staged paths, whitespace check, original dirty files still unmodified; commit scoped files NetCTC with RED/GREEN evidence and limitations.
