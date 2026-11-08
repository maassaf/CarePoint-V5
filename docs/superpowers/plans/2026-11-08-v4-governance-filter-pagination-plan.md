# Governance Queue Filtered Pagination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep Provider/Doctor Credential Review Queue cards and controls in agreement after filtered result changes, resetting search navigation to page one.

**Architecture:** Use the already-imported shared `clampPage` only to derive a local effective page from `filtered.length`. Use that value for both the result slice and its `AdminPagination` prop; reset pagination inside the two filter handlers.

**Tech Stack:** Next.js React TypeScript TSX; dependency-free Node `node:test` source-contract regression.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-governance-filter-pagination-design.md`

## Global Constraints

- Work only in linked candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107` on `candidate/v4-ci-admin-otp-catalog-20261107`.
- All VPS actions exclusively through VPS SSH Gateway plugin node `vps-limited`.
- Never inspect/alter protected `.github/workflows/*`, denied release ledger, or three pre-existing modified files (`.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`).
- Preserve V3, running services, database, configuration; no `.env`, install, push, merge, deploy, or broad git cleanup.
- Commit author/committer: `NetCTC <netctc@gmail.com>`. Code/docs in English.

## Review Focus

- Page 3 of 25 matches changes to 12 through a decision/refresh: last two cards must remain visible as page 2/2.
- A search query change or review-state selection resets page to 1 without clearing selected filter.
- Zero matches: existing empty-state message and 1/1 pagination.
- No change to credential approval, evidence documents, provider profile, archive or audit.
- Keep page-size selection resetting page and preserve existing pagination size, responsive UI and multi-language labels.

---

### Task 1: Governance queue pagination coherence

**Files:**
- Create: `apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs`
- Modify: `apps/admin/components/ProviderGovernanceQueue.tsx`

**Interfaces:**
- Consumes existing `clampPage(page:number,total:number,pageSize:number)`.
- Produces local `safePage:number` after `filtered` is computed; cards and `<AdminPagination>` must both use it.

- [ ] **Step 1 — RED test:** Add a `node:test` source-contract test reading only `ProviderGovernanceQueue.tsx`, asserting `const safePage=clampPage(page,filtered.length,pageSize);`, `paginateItems(filtered,safePage,pageSize)`, `<AdminPagination page={safePage}`, no old raw filtered-slice, and that both query/state `onChange` handlers include `setPage(1)`.
- [ ] **Step 2 — Observe failure:** Execute `node --test apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs` and confirm the new assertions fail due to missing behavior; existing source smoke remains unaffected.
- [ ] **Step 3 — Minimal implementation:** Add the local safe page immediately after `filtered` useMemo. Pass it to the two filtered pagination consumers. In query and state `onChange`, preserve the existing setters and also reset `setPage(1)`. Do not change `load`, shared helper, metrics, decisions, or archival UI.
- [ ] **Step 4 — GREEN and regressions:** Rerun the new script; run the previously safe `node --test apps/admin/scripts/v4-security-audit-two-column-smoke.mjs` and `node apps/admin/scripts/v2-b6-governance-smoke.mjs`. Inspect scoped diff and `git diff --check -- <two targets>`. Record supported Node22/React/browser checks as NOT_RUN if unavailable, and full Admin suite failures explicitly.
- [ ] **Step 5 — Commit:** Stage only the two target paths and commit `fix(admin): align governance filtered pagination` as NetCTC; no push.
