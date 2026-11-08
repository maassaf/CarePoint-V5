# V4 Admin Master-Data Refresh Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this plan task-by-task.

**Goal:** Reject malformed Admin catalog refresh results without showing false Saved feedback or clearing valid lists.

**Architecture:** Pure ESM validator at the catalog boundary; consume it in `load()` after both requests and before either state update. Keep the shared HTTP helper and save/toggle interfaces unchanged.

**Tech Stack:** Next.js TSX, Node ESM tests, Node 18 source-only test runtime.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-master-data-response-integrity-design.md`

## Global Constraints

- Worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, candidate branch only. Author/committer `NetCTC <netctc@gmail.com>`.
- VPS exclusively via VPS SSH Gateway `vps-limited`. No direct SSH, `npm install`, production/live access, push, merge, deployment, `.env`, main/V3 changes.
- Preserve without reading/editing the three existing dirty paths: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.
- Do not access denied `.github/workflows/v4-test.yml` or previously denied auth-proxy smoke script.
- Node18 checks are limited evidence; Next/TypeScript/browser UAT remains NOT_RUN.

## Review Focus

1. Both valid empty arrays: retain empty state and publish supplied success.
2. Either invalid list: throw before state update, preserve old state and suppress success.
3. Null/primitive/array row: rejected before render.
4. Existing partially translated legacy rows: still accepted if identity fields are valid.
5. Toggle/mount default refresh: no artificial Saved message.

---

### Task 1: Validate both catalogs before committing refresh feedback

**Files:**
- Create: `apps/admin/lib/master-data-catalog-validation.mjs`
- Create: `apps/admin/lib/master-data-catalog-validation.d.mts`
- Create: `apps/admin/scripts/v4-master-data-catalog-validation.test.mjs`
- Modify: `apps/admin/app/master-data/page.tsx` (import and `load()` only)
- Modify: `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs` (source-only contract)

**Interfaces:**
- `parseMasterDataCatalogList(value, kind)` returns original input array unchanged or throws.
- `kind` accepts `'specialties' | 'provider-categories'` and controls required `code` vs `slug`.
- `load(successMessage = "")` remains callable unchanged.

- [ ] **Step 1 — RED:** Write Node ESM tests for valid sample/empty arrays, rejection of object/null/non-array, rejection of null/array/primitive rows, missing or blank `id`, missing or blank `code`/`slug`, and preserved rows with partial translations. Test must import the real helper and initially fail due to missing helper.
- [ ] **Step 2 — GREEN:** Implement minimal non-mutating helper and `.d.mts` declaration; run the dedicated test until all cases pass.
- [ ] **Step 3 — Integrate:** In `load()`, call validator for both responses **before** either `setSpecialties` or `setCategories`; preserve existing `catch`, `finally`, and success order. Do not alter the shared `request` JSON fallback.
- [ ] **Step 4 — Guard:** Update the existing clean source smoke to require both validation calls before any state updates and to reject the old `Array.isArray(x) ? x : []` fallback. Run it, label tests, and form-layout source test. If practical, verify RED on pre-integration source before changing it.
- [ ] **Step 5 — Verify/commit:** `git diff --check` on exact edited paths, confirm 3 dirty paths only, commit scoped files with NetCTC identity. Document exact Node18 test counts and Next/DOM UAT NOT_RUN.
