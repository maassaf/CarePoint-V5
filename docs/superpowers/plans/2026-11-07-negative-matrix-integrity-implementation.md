# CarePoint V4 Negative Regression Matrix Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ensure the 38-case unexecuted negative regression specification cannot silently lose, duplicate, substitute or falsely PASS a case, without claiming application UAT acceptance.

**Architecture:** Keep the human-readable Markdown matrix authoritative for case actions and assertions, with an independent versioned JSON ID/policy inventory. A dependency-free Node CLI validates their agreement and the linked release ledger. Wire the CLI as an early pre-`npm ci` source contract in the existing V4 test workflow.

**Tech Stack:** Node built-ins (`node:fs`, `node:assert/strict`, `node:test`); JSON; Markdown; GitHub/Forgejo-compatible Actions YAML.

**Spec:** `docs/superpowers/specs/2026-11-07-negative-regression-matrix-integrity-design.md` (approved approach A) and `docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md`.

## Global Constraints

- Work only in isolated `candidate/v4-ci-admin-otp-catalog-20261107`; never modify `main`, V3, shared DBs or deployments.
- Any VPS operations use only VPS SSH Gateway node `vps-limited`; no direct/legacy SSH, no secrets or privilege escalation.
- No npm install, Node/Flutter SDK downloads, Docker, DB/PSP calls, push, PR, merge or deployment.
- Node source contract must run with available Node 18 built-ins; project full test/build still needs Node `>=22.11.0 <25`, npm `>=10`.
- Every case remains `NOT_RUN` or `BLOCKED_POLICY`; success cannot claim runtime, clinical, financial or release PASS.
- Code, tests and docs in English; no `.env`. Commit as `NetCTC <netctc@gmail.com>`.

## Review Focus

1. A deleted case plus duplicate replacement must fail even when the number of rows stays 38 (Task 1).
2. A forged `PASS`, lowercase state or downgrade of policy-bound case to `NOT_RUN` must fail by case ID (Task 1).
3. A literal PASS in explanatory prose or evidence schema must not fail the document; CRLF/reordering must be accepted (Task 1).
4. A malformed table header, row with missing cell or case-like row outside its section must fail with line-aware diagnostics (Task 1).
5. The new CI step cannot claim clinical/UAT PASS and must be placed before dependency installation without removing existing branch policy checks (Task 2).

---

### Task 1: Independent inventory and fail-closed Node contract

**Files:**
- Create: `docs/testing/v4-negative-regression-inventory.json`
- Create: `.ci/v4-negative-regression-matrix-contract.mjs`
- Create: `.ci/v4-negative-regression-matrix-contract.test.mjs`
- Read: `docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md`
- Read: `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

**Interfaces:**
- Consumes: current Markdown headings/four-column case rows, ledger anchored phrase `defines **38 unexecuted**`, and all current case IDs.
- Produces: executable CLI `node .ci/v4-negative-regression-matrix-contract.mjs`; success output contains `SPEC_CONTRACT_PASS`, `humanUatExecuted=false`, `productionAcceptance=false`; errors have nonzero exit code and specific ID/line context. The pure validator can accept in-memory fixtures for tests.

- [ ] **Step 1: Write behavioral tests before validator implementation.** Tests must cover current authentic files as a positive control; forged `PASS` on `TR-NEG-01`; duplicated/deleted/replaced IDs; `requiresPolicy` downgrade; wrong ledger count; missing/empty cell and malformed header/section; benign prose PASS, row reordering and CRLF; future manifest version adding a valid new case to all three artifacts. Record the specific mutation each test catches.
- [ ] **Step 2: Execute RED.** Run `node --test .ci/v4-negative-regression-matrix-contract.test.mjs` and record failing assertion(s) caused by missing validation behavior; no compile/framework failure may be counted as an application RED.
- [ ] **Step 3: Implement minimal manifest+validator.** Manifest `schemaVersion:1`, `inventoryVersion:1`, `cases:[{id,requiresPolicy}]`; exact IDs TR-NEG-01..06, PAT-NEG-01..07, ADM-NEG-01..11, FIN-NEG-01..14; exactly 15 policy flags true. Parse only recognized headings/table cells, rejecting duplicate/malformed sections/rows. No approval-transition mechanism in this slice.
- [ ] **Step 4: Execute GREEN and regressions.** Run `node --test .ci/v4-negative-regression-matrix-contract.test.mjs`, then `node .ci/v4-negative-regression-matrix-contract.mjs`; require zero failures and explicit spec-only output. Run existing `node .ci/integrated-test-version-contract.mjs` and `node .ci/v4-test-pr-branch-contract.mjs` as source-only controls.
- [ ] **Step 5: Commit task 1.** Stage only three new files; run `git diff --cached --check`; commit with NetCTC identity. Record exact SHA and tests, never label clinical UAT PASS.

### Task 2: Pre-dependency CI wiring and traceability

**Files:**
- Modify: `.github/workflows/v4-test.yml` (after branch-policy contract, before `npm ci`)
- Modify: `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` (link integrity contract, classify as source-only)
- Test: `.ci/v4-negative-regression-matrix-contract.test.mjs` (source workflow wiring assertion)

**Interfaces:**
- Consumes: Task 1 CLI and success/error semantics.
- Produces: additive early V4 workflow step running the CLI; existing workflow branches and other steps untouched.

- [ ] **Step 1: Add a failing workflow-wiring test** asserting the actual workflow invokes the new CLI before the dependency-install step; run `node --test .ci/v4-negative-regression-matrix-contract.test.mjs` and see expected RED on missing wiring.
- [ ] **Step 2: Add minimal workflow step** `Verify negative regression specification integrity` invoking `node .ci/v4-negative-regression-matrix-contract.mjs` immediately after existing branch contract. Update the ledger to state that this validates document integrity only; future Forgejo Actions execution unverified.
- [ ] **Step 3: Verify GREEN** with full new Node test, CLI, existing two CI source contracts, `git diff --check` and workflow source inspection. Explicitly report that full `npm test` / Flutter / PG16 suite did not run due incompatible observer runtime/resources.
- [ ] **Step 4: Commit task 2** under NetCTC identity; do not push/merge/deploy. Independent reviewer checks task spec, code quality, source contract classification and changed-file scope.

## Completion boundary

The work is a *candidate-only document integrity gate*, not 38 executed tests.
No SEC/ADM/FIN defect or release acceptance can be marked fixed or PASS as a
result of this plan. Actual Forgejo runner execution and downstream Node 22,
Flutter and PostgreSQL acceptance remain separately blocked.
