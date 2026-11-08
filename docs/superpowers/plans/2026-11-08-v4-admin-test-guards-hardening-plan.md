# Admin Master Data Test Guard Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close two reviewed test-coverage gaps without changing production behavior.

**Architecture:** Extend existing Node standard-library assertions in two independent test files. No product module changes.

**Tech Stack:** Node18 `node:test` and `node:assert`; read-only source-contract smoke.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-test-guards-hardening-design.md`

## Global Constraints

- Only `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, VPS operations exclusively via VPS SSH Gateway node `vps-limited`.
- Do not read or edit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or `.github/workflows/v4-test.yml`.
- No application code, V3, services, main, remote/push/merge/deploy, dependency install or `.env`. NetCTC <netctc@gmail.com> author/committer.
- Focused Node18 tests only. Full Node22 Next/Flutter DOM/UAT NOT_RUN.

## Review Focus

- Non-string labels 0, false and object must be rejected in each relevant locale without throwing.
- The helper test checks literal missing-locale arrays and consumes the actual helper.
- The feedback guard fails if the mutation request token is missing from either save handler.
- Feedback guard still fails if mutation occurs after refresh.
- Existing test cases continue to pass unchanged.

---

### Task 1: Two small test assertions

**Files:**
- Modify: `apps/admin/scripts/v4-master-data-label-validation.test.mjs`.
- Modify: `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs`.

**Interfaces:**
- Consumes: existing exported `missingMasterDataLabelLocales` and existing extracted source-contract Save handler bodies.
- Produces: stronger assertions only; no new exported interface.

- [ ] **Step 1: Inspect both current tests.** Name the exact defect each assertion would catch; do not alter production code.
- [ ] **Step 2: Add a table-driven helper unit test** with literal expected missing-locale arrays for non-string 0, false, object (and optionally array) inputs, alongside other valid labels.
- [ ] **Step 3: Strengthen feedback guard.** Assert `requestIndex >= 0` and `refreshIndex >= 0` before existing `requestIndex < refreshIndex`, for each Save handler, with actionable failure messages.
- [ ] **Step 4: Run focused tests and scoped whitespace.** `node --test apps/admin/scripts/v4-master-data-label-validation.test.mjs` and `node apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs`; verify both PASS. This is characterization and guard hardening of existing correct behavior, so do not claim RED→GREEN against a missing feature. Note React UI UAT NOT_RUN.
- [ ] **Step 5: Commit only these two test files** as NetCTC and request independent task review.
