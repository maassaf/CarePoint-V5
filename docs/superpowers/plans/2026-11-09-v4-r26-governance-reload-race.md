# R26 Governance Reload Race Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure only the latest valid Admin governance GET can update queue/UI state, including when a previously pending request settles after an approved/rejected case.

**Architecture:** Add a generation ref to the existing `ProviderGovernanceQueue.load()`, guard all post-await response/error/finally effects and the 401 redirect, and invalidate on effect cleanup. Demonstrate stale GET resurrection RED, then GREEN with a dependency-free Node18 synthetic deferred-response harness executing the actual extracted `load` and `act` callback bodies rather than duplicate pseudocode.

**Tech Stack:** React TypeScript source (Next Admin); Node18 `node:test`, `node:assert/strict`, `node:vm` built-ins for source/model verification.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-r26-governance-reload-race.md`

## Global Constraints

- Existing isolated candidate worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, baseline HEAD `058297f`. Use exclusively plugin VPS SSH Gateway tools on node `vps-limited` for any VPS operation.
- Modify production path only `apps/admin/components/ProviderGovernanceQueue.tsx`; add one focused test `apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs`. Existing R25 smoke change allowed only if its extraction contract truly requires it; document explicitly. Plan/spec live in docs/superpowers.
- No reading/editing/staging/committing these pre-existing user-dirty paths: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.
- No production app, Node22 installs, Flutter, `.env`, secrets, sudo, database, network app calls, V3, push/merge/deploy. Node18-only source smoke; don't claim Next/React runtime.

## Review Focus

1. Earlier GET success after later GET success or error: no rows/page/error/working/loading/redirect overwrite; R25 removed row stays absent.
2. Earlier fetch resolves before newer GET but earlier `json()` resolves afterward: no stale state, even with two separate await boundaries.
3. Earlier GET rejection, malformed JSON, non-OK, or 401: no stale error, spinner stop or redirect; current GET variants retain existing handling.
4. Effect cleanup/scope change: invalidates old pending GET, subsequent valid invocation works and correct kind/family filtering persists.
5. POST denied/failed/nonterminal actions and review-note validation: R25 contracts remain unchanged and passing; pagination and actionable-state filtering remain intact.

---

### Task 1: Guard Governance GET Settlement

**Files:**
- Modify: `apps/admin/components/ProviderGovernanceQueue.tsx` (imports, component ref, `load` and effect only).
- Create: `apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs`.
- Test unchanged: `apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs`, `v4-provider-governance-request-changes-review-smoke.mjs`, `v4-provider-governance-pagination-smoke.mjs`, `v2-b6-governance-smoke.mjs`.

**Interfaces:**
- Consumes current `load()` and `act(...)` closures, `setRows`, `setPage`, `setLoading`, `setError`, `fetch`, `window.location`, kind/family props and `useEffect`.
- Produces a private `useRef<number>(0)` generation owner. No API changes, exports or backend events.

- [ ] **Step 1: Write test first** to extract actual `load()` and `act()` callback bodies with explicit one-owner assertions. For VM compilation strip only the known `(payload as Onboarding[])` cast. Use deferred fetch/JSON promises, synthetic rows, endpoint-specific fetch, functional React-like setters, `clampPage` mock and redirect recorder; prove a stale GET can currently reinsert terminal X after action B success, overwrite an error, clear loading prematurely, or redirect on stale 401.
- [ ] **Step 2: Run RED** `node --test apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs`; expect behavior assertions to fail specifically for stale response ordering on base `058297f`, not parse errors or a test that merely detects a missing token.
- [ ] **Step 3: Minimal implementation** import `useRef`, initialize `loadSequence`, increment/capture at load entry; after both awaited fetch and awaited JSON, discard stale request; gate `catch`/`finally` writes; add `useEffect` cleanup that increments generation. Keep existing server filtering / page setter adjacency to preserve R25 test contract where feasible.
- [ ] **Step 4: Run GREEN** new test and all four existing Admin governance Node source scripts; include successful current GET, latest GET error, stale 401, deferred JSON ordering and effect cleanup tests in new script. Verify selected command output and `git diff --check` scoped paths, plus branch/dirty protected path names. If any test must be limited, label it explicitly.
- [ ] **Step 5: Independent reviewer** checks spec compliance, code quality, and evidence boundaries. Root coordinator, after verified review, stages exact owned paths and commits candidate-only. No other agent may stage/commit.

## Execution ruling

Run in the established subagent-driven mode with read-only parallel work already completed. Only the race-fix implementer writes code; final integration and publication decisions stay with root/user. A full Next build and authenticated UAT remain NOT_RUN until compatible isolated tooling and fixtures exist.
