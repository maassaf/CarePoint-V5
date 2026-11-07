# ADM-02 Status-only Unit Activation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the alternate API path that can disable an in-use clinical measurement unit while preserving metadata editing and the guarded status endpoint.

**Architecture:** The Nest observation service rejects any own `active` key during the generic details update, prior to database access. State changes remain behind the existing `setUnitActive` permission and reference guard. A dependency-free source-contract test protects the exact service/API structure now; real Nest/Prisma HTTP and concurrency checks remain unexecuted until a compatible runner is available.

**Tech Stack:** NestJS/TypeScript, Prisma/PostgreSQL, Node source-contract tests (`node:test`), existing Next.js Admin BFF/UI.

**Spec:** `docs/superpowers/specs/2026-11-08-adm02-status-only-unit-activation-design.md` (user approved design 2026-11-08; option A explicitly selected).

## Global Constraints

- Only isolated worktree `candidate/v4-ci-admin-otp-catalog-20261107`; protect `main`, V3 and all live deployments; no push/PR/merge/deploy.
- No `.env` files, no production secrets, no schema/data regeneration, no real database or external PSP requests.
- Author all local commits `NetCTC <netctc@gmail.com>`; use only plugin VPS SSH Gateway `vps-limited` for remote operations.
- `PATCH /admin/clinical-metrics/units/:code` changes details, never active; any own `active` value is HTTP 400 before mutation.
- Preserve nullish details-body normalization to `{}`; reject arrays and non-null primitives with HTTP 400. Never rely on truthiness.
- `PATCH /admin/clinical-metrics/units/:code/status` retains `CATALOG_MANAGE`, strict boolean `active`, and HTTP 409 protection for units used in any ACTIVE observation-type version, canonical or allowed.
- Frontend `ClinicalMetricsManager.tsx` currently routes edits to generic PATCH, toggles to `/status`; do not change these calls.
- Report source-contract PASS separately from Nest/Prisma runtime, Node 22/npm, Flutter, PostgreSQL, human UAT and deployment acceptance (NOT_RUN without evidence).

## Review Focus

1. Own `active` value `undefined`, `null`, `false`, `true`, string, number or object must be rejected, even when paired with valid metadata (Task 1 test).
2. Object with its own `hasOwnProperty` field must not bypass the presence check (Task 1 test).
3. Array, string and number body must produce intentional HTTP 400, not an accidental TypeError/500; nullish bodies preserve prior normalization (Task 1 test).
4. Metadata edit cannot alter an existing unit's `active`, and `/status` protection remains unchanged for canonical and allowed ACTIVE references (Tasks 1–2 tests).
5. Existing permissions and Admin UI separate edit/toggle calls cannot be weakened by the change (Task 2 test).

---

### Task 1: Enforce status-only contract in the observation service

**Files:**
- Modify: `services/api/src/modules/observation/observation.service.ts` (`UpdateUnitInput` and `updateUnit`).
- Create: `.ci/v4-adm02-unit-status-contract.mjs` (dependency-free static source contract; explicitly not a runtime test).
- Create: `.ci/v4-adm02-unit-status-contract.test.mjs` (Node mutation/regression tests for this source contract).

**Interfaces:**
- Consumes: existing `ObservationService.updateUnit(_principal: AuthPrincipal, code: string, input: UpdateUnitInput)` and Nest `BadRequestException`.
- Produces: `UpdateUnitInput` containing only `dimension?: string` and `labels?: Labels`; generic update never accepts `active` and writes metadata only. `/status` remains unchanged.

- [ ] **Step 1: RED tests.** Add named `node:test` cases asserting the source contract rejects the current service's `active?: boolean`, missing safe own-property check, active update projection, and missing body-shape validation; include source fixture mutations and positive guard cases. Run `node --test .ci/v4-adm02-unit-status-contract.test.mjs` and record an expected failure against current service.
- [ ] **Step 2: Minimal implementation.** At service entry normalize nullish input to `{}`; ensure non-null payload is a non-array object; reject `Object.prototype.hasOwnProperty.call(details, "active")` with `BadRequestException` directing clients to `/status`, **before lookup or update**. Remove `active` from `UpdateUnitInput` and from the `measurementUnit.update` data projection. Leave other service methods unchanged.
- [ ] **Step 3: GREEN tests.** Run the new test command plus `node .ci/v4-adm02-unit-status-contract.mjs`, existing `node services/api/scripts/v2-admin-clinical-metrics-ui-smoke.mjs`, and existing `.ci/v4-negative-regression-matrix-contract.mjs`. Record only executable source-contract results; document which semantic/HTTP assertions still need Node 22/Nest/PostgreSQL.
- [ ] **Step 4: Commit.** Stage only the three Task 1 files, run `git diff --cached --check`, commit `fix(adm): enforce status-only unit activation` under NetCTC.

### Task 2: Wire contract and record verification limits

**Files:**
- Modify: `.github/workflows/v4-test.yml` (`node-build` job, after existing negative regression source gate, before `npm ci`).
- Modify: `.ci/v4-adm02-unit-status-contract.test.mjs` (workflow wiring contract).
- Modify: `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` (source-only gate and `ADM-02` no-runtime-PASS boundary).

**Interfaces:**
- Consumes: Task 1 CLI `node .ci/v4-adm02-unit-status-contract.mjs`, which exits nonzero on source contract violations.
- Produces: a deterministic pre-install CI step; no change in workflow triggers, dependencies, application deployments or UAT state.

- [ ] **Step 1: RED workflow test.** Test that the existing `node-build` job has one unconditional `Verify ADM-02 status-only unit updates` step after `Verify negative regression specification integrity` and before `npm ci`, invoking the Task 1 CLI. Confirm it fails before wiring.
- [ ] **Step 2: Add the one named Node step** in `.github/workflows/v4-test.yml` without changing other jobs or actions.
- [ ] **Step 3: GREEN and integration checks.** Run Task 1 test suite, CLI, original negative regression test suite, two preexisting CI source contracts and `git show --check`; record counts and limitations. Add truthful ledger entry: source gate only, HTTP/race tests `NOT_RUN`, no clinical/release acceptance.
- [ ] **Step 4: Commit.** Stage only Task 2 files, commit `ci: gate ADM-02 unit status contract` under NetCTC.

## Deferred runtime acceptance (no fabricated PASS)

- With a compatible Node 22/npm/Prisma/PostgreSQL runner, add or run Nest/controller integration tests that assert actual HTTP 400 and no writes for all own `active` values, strict `/status` boolean behavior, canonical and allowed ACTIVE-reference HTTP 409, successful metadata-only updates, `CATALOG_MANAGE` denial, and source/UI compatibility.
- Test concurrent ACTIVE metric-version activation vs unit deactivation in an isolated database. The current dedicated status guard is not proven race-free; this plan does **not** authorize altering its transaction model without a separate design.
- An implementation may be source-reviewed and committed without those tools, but cannot be declared functional UAT PASS, race-safe or production-ready.
