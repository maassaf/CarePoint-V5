# CarePoint V4 Admin Latest Refresh Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement task-by-task.

**Goal:** Prevent older Admin catalog loads from overwriting newer data, feedback or busy state.

**Architecture:** A component-local monotonic `useRef<number>` generation; all async completion branches of `load()` are gated by generation identity. Effect cleanup invalidates in-flight loads.

**Tech Stack:** Next.js/React TSX, existing Node18 source-only contract smoke scripts.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-latest-refresh-design.md`

## Global Constraints

- Existing linked worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, NetCTC Git identity.
- VPS exclusively through VPS SSH Gateway `vps-limited`; no direct SSH, packages/install, push, merge, deploy, V3/main, live API, `.env`.
- Do not read/edit dirty paths `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` or denied workflow/auth smoke paths.
- This task is **GET refresh ownership only**; mutation serialization and editor-revision protection remain separate. Node22/browser UAT NOT_RUN.

## Review Focus

1. A older-success vs B newer-success completes in both orders: B wins.
2. A stale-error after B success, and A stale-finally while B pending: B message/busy survive.
3. B invalid response after A valid: A cannot publish success; previous lists remain, B error visible.
4. Effect cleanup invalidates pending request; Strict Mode replay receives newer generation.
5. `load(t.saved)` vs `load()` latest policy, atomic validation, and unchanged four-locale feedback.

---

### Task 1: Gate Admin `load()` completion with request identity

**Files:**
- Modify: `apps/admin/app/master-data/page.tsx` (`useRef` import, ref state, `load()` and effect cleanup only).
- Modify: `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs` (preserve earlier assertions while accommodating guard and cleanup).
- Create: `apps/admin/scripts/v4-master-data-latest-refresh-smoke.mjs` (focused source contract).

- [ ] **RED:** Add new source-only smoke that checks ref creation, monotonic request increment before busy reset, current-generation guard before both setters, checks in catch/finally, and effect cleanup invalidation. Confirm targeted fail on prior source.
- [ ] **GREEN:** Implement minimal `useRef` generation and guards; ensure no `await` occurs between accepted token check and catalog commits. Don't alter save/cancel/toggle handlers or shared `request()`.
- [ ] **Regression:** Update existing feedback source guard to reflect ownership, retaining both-list validation, success/error ordering, `load(t.saved)` callers and default clearing; run it plus new smoke, real 34 helper tests and admin form-layout smoke.
- [ ] **Commit:** Scoped `git diff --check`, author `NetCTC <netctc@gmail.com>`, exact allowed files only; record RED/GREEN, tests, runtime limits, original dirty status.
