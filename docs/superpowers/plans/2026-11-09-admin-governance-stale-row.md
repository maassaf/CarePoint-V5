# Admin Governance Stale Row Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure a successfully approved/rejected governance application immediately leaves the Admin actionable queue even when the follow-up refresh fails.

**Architecture:** Keep the backend action and reload as-is. Add a local, success-only terminal row dismissal before the existing reload, and replace the old source-only invariant that forbade local row updates with a VM-executed callback regression. The server still supplies authoritative queue snapshots on subsequent successful GET.

**Tech Stack:** Next.js React TypeScript source; `node:test`, `node:vm` on Node 18 for dependency-free source tests.

**Spec:** `docs/superpowers/specs/2026-11-09-admin-governance-stale-row.md`

## Global Constraints

- Existing linked candidate worktree/branch only. Preserve the three pre-existing dirty paths untouched.
- Exactly two production/test paths authorized: `apps/admin/components/ProviderGovernanceQueue.tsx`, `apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs`; create a focused new script only if needed for meaningful executable coverage.
- No dependencies, `.env`, Docker, SSH outside VPS SSH Gateway, V3, live APIs, real OTP, push, merge, or deploy.
- Tests are **source-level**, not Next build or authenticated UAT; do not claim more.

## Review Focus

1. Terminal POST success + follow-up refresh failure: processed row absent, unrelated rows retained.
2. Terminal POST failure: processed row still present, note retained, refresh not called.
3. Nonterminal action success: `request-changes`/credential action remain visible until refreshed.
4. Unauthorized POST: redirect to login and no local dismissal.
5. Other states/filters/pagination: keep existing source checks and no new bypass.

---

### Task 1: Client Queue State After Terminal Action

**Files:**
- Modify: `apps/admin/components/ProviderGovernanceQueue.tsx`, within `act` after confirmed `response.ok`.
- Modify: `apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs`, replacing the outdated "no client-side delete" invariant with executed callback behavior.

**Interfaces:**
- Consumes: existing `act(row: Onboarding, action: GovernanceAction, credentialId?: string)` and React `setRows` state setter; existing `load()` and `setNotes` unchanged.
- Produces: success-only `approve`/`reject` row dismissal before `await load()`; no new export/API.

- [ ] **Step 1: Write a failing source regression** that extracts/runs actual `act` body (like `v4-provider-governance-request-changes-review-smoke.mjs`) with synthetic POST/GET-success-or-failure stubs; assert terminal success removes only the matching row and calls reload, failed POST and nonterminal POST preserve it, unauthorized POST never removes.
- [ ] **Step 2: Run** `node --test apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs`; expect the new terminal-success test to **FAIL** because no success-only local dismissal exists.
- [ ] **Step 3: Add minimal `setRows(current => current.filter(item => item.id !== row.id))`** after `response.ok` only when `action === "approve" || action === "reject"`, before `await load()`. Leave note clearing, 401 handling, credential actions, and server filtering intact.
- [ ] **Step 4: Rerun** both actionable and request-changes smoke tests; expect all **PASS**. Run other existing governance pagination and B6 smoke tests, plus `git diff --check --` for the two paths. Note exact counts; do not claim browser coverage.
- [ ] **Step 5: Handoff** to independent spec/quality reviewer. Only root coordinator may commit exact scoped files after review; do not stage protected user changes.

## Handoff

Execute as requested with parallel audits and a fresh isolated implementer followed by independent review. Record any ruling or remaining NOT_RUN evidence in the R25 ledger/report before candidate-only commit.
