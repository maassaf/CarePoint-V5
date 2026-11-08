# CarePoint V4 Specialty Parent Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent Admin from offering or submitting invalid specialty parent choices while preserving existing selections transparently.

**Architecture:** Add a pure `.mjs` graph selector and TypeScript declaration. Integrate the result into the existing master-data form and render a localized invalid-selection warning. No API change; the existing server guard remains authoritative.

**Tech Stack:** Next.js/TypeScript/React, dependency-free Node `node:test` source/model tests.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-twelfth-wave-parent-picker-design.md`

## Global Constraints

- Work only on isolated `candidate/v4-ci-admin-otp-catalog-20261107` worktree.
- Write only `apps/admin/lib/master-data-specialty-parent-options.mjs`, `apps/admin/lib/master-data-specialty-parent-options.d.mts`, `apps/admin/app/master-data/page.tsx`, and `apps/admin/scripts/v4-master-data-specialty-parent-options.test.mjs`.
- Preserve inactive options, root choice, ordering, original objects, current parent until explicitly replaced, all four locale dictionaries, server validation and existing save errors.
- Never inspect/edit `.ci` files, user-dirty UAT ledger or forbidden auth/CI sources. No installs, deployment, main merge, live API, DB, `.env` or V3 edits.
- Node 18 source gates only; Node >=22.11, Next/Prisma builds, authenticated UI UAT and PostgreSQL concurrency are NOT_RUN.

## Review Focus

1. A direct or multi-level descendant must never be offered as the edited specialty's new parent.
2. A corrupt cycle, dangling ancestor, malformed parent link or duplicate ID must not hang, misroute or offer an unsafe option.
3. Inactive but otherwise valid parents must remain selectable.
4. An existing now-invalid saved parent must remain visible as invalid and must not be submitted or silently cleared.
5. Long hierarchies and frozen input arrays/rows must be handled without recursion or mutation.

## Task 1: Eligibility helper and Admin integration

**Files:**
- Create: `apps/admin/lib/master-data-specialty-parent-options.mjs`
- Create: `apps/admin/lib/master-data-specialty-parent-options.d.mts`
- Modify: `apps/admin/app/master-data/page.tsx` (existing `specialtyParents` memo, form/select, save guard and four locale dictionaries)
- Test: `apps/admin/scripts/v4-master-data-specialty-parent-options.test.mjs`

**Interfaces:**
- Export `selectEligibleSpecialtyParents(rows, editedId)`; `rows` is an array of `{id:string,parentId?:string|null}` plus untouched additional fields; `editedId` is `string|null|undefined`; returns a filtered array of the original row references in input order.
- The page computes the eligible option IDs from the helper, treats root `''` as valid, and never serializes a now-invalid nonblank `parentId`.

- [ ] Step 1. Write behavior tests with hand-derived fixtures for all five Review Focus classes; include create/edit, valid ancestors/siblings, deep chains, duplicate and dangling IDs and object identity. Write a source-wiring assertion only for the integration boundary, not as a substitute for helper behavior tests.
- [ ] Step 2. Run `node apps/admin/scripts/v4-master-data-specialty-parent-options.test.mjs` on pre-change code and record expected RED because the helper is absent and the UI currently self-filters only.
- [ ] Step 3. Implement the minimal non-mutating, iterative eligibility selector and declaration. Reject a candidate when its full upward chain is missing, malformed, repeated, ambiguous or reaches the edited ID. Preserve inactive valid candidates.
- [ ] Step 4. Wire the helper to the page, render disabled fallback option and localized `parentInvalid` warning when an old `parentId` is not eligible, provide `aria-invalid`/`aria-describedby`, block save until an explicit valid choice, and keep the root option and server error handling unchanged.
- [ ] Step 5. Run new source test for GREEN. Run existing `v4-master-data-catalog-validation.test.mjs`, `v4-master-data-label-validation.test.mjs`, latest-refresh, single-flight, save-feedback tests; run `git diff --check` scoped. Do not run broad `npm test` because of restricted sources and missing dependencies.
- [ ] Step 6. Submit exact changed paths for independent source review. Only after review and root fresh verification may the root stage and commit those exact paths.

## Gate

Source-only candidate GO requires RED→GREEN evidence, clean scoped regressions, review of selection/fallback/save behavior, unchanged user-dirty paths and no release claims. Any unsupported UI compile/widget or Postgres assertions remain explicitly NOT_RUN.
