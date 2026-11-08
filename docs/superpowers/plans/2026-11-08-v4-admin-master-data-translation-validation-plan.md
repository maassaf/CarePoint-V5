# Admin Master Data Required Translations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Block incomplete specialty/category translation submissions and show inline, localized feedback until all four labels are filled.

**Architecture:** A pure ESM `.mjs` validation helper defines the four required locales and identifies whitespace-only blanks, with a matching `.d.mts` TypeScript declaration. Each form tracks its own validation-attempt flag and derives current invalid fields from draft labels so corrections clear errors immediately. Reuse existing API requests, errors and edit/reset workflows.

**Tech Stack:** Next.js TSX/React, TypeScript declarations for dependency-free JS helper, Node standard `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-master-data-translation-validation-design.md`

## Global Constraints

- Only worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107` on the candidate branch; VPS access exclusively via VPS SSH Gateway node `vps-limited`.
- Preserve V3, deployed services, API, Git remotes, main, unrelated changes, protected workflows and release ledger.
- Git author and committer: `NetCTC <netctc@gmail.com>`; no push, merge, deploy, or dependency installation.
- Do not read or edit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or `.github/workflows/v4-test.yml`.
- No `.env`; code and docs in English.
- A standalone helper test on Node 18 is not full Node 22 Next build, TypeScript typecheck or UI interaction UAT.

## Review Focus

- Empty, missing, whitespace-only, and mixed labels: all missing languages detected in fixed EN/AR/FR/ES order.
- Unicode/Arabic nonempty labels count as present; correction clears only the corrected field error.
- Both specialty and category save requests are blocked if required translations are incomplete.
- Cancel/edit/success reset the appropriate validation-attempt state without changing other form drafts.
- Valid POST/PATCH, backend authorization errors and deactivation behavior remain unchanged.

---

### Task 1: Shared label check and inline Save guard

**Files:**
- Create: `apps/admin/lib/master-data-label-validation.mjs` and `.d.mts` (explicit ESM under Node 18 and TypeScript).
- Create: `apps/admin/scripts/v4-master-data-label-validation.test.mjs` for genuine pure function tests.
- Modify: `apps/admin/app/master-data/page.tsx` solely for label validation and feedback.

**Interfaces:**
- Produces: `missingMasterDataLabelLocales(labels: Partial<Record<"en"|"ar"|"fr"|"es", string|null|undefined>>|null|undefined): ("en"|"ar"|"fr"|"es")[]` in fixed locale order, treating whitespace-only labels as missing.
- Consumes: existing draft `specialtyEdit.labels`, `categoryEdit.labels`, translation table `text[locale]`, `request()` and Save/Edit/Cancel handlers.

- [ ] **Step 1: Write failing functional unit tests.** Test all four missing, each single missing, whitespace-only, Unicode nonempty, missing keys/nullish field and whole input, corrected value, and fixed order. Run `node --test apps/admin/scripts/v4-master-data-label-validation.test.mjs` to capture expected RED (missing helper/module), not a syntax/ESM parsing error.
- [ ] **Step 2: Implement minimal pure helper and declaration.** Match API `.trim()` nonempty requirement. Run targeted Node unit suite to capture GREEN, with no external effects.
- [ ] **Step 3: Wire specialty/category Save guards and per-form attempted state.** At Save, mark attempted; return before `request` when helper reports missing. Derive visible errors from latest labels; add `required`, attempted-sensitive `aria-invalid`, conditional `aria-describedby` and localized field-specific message with language code. IDs must include form kind and locale. Prefer focusing first invalid input; correction clears errors immediately; Cancel/Edit/success reset attempted flag. Preserve all existing payloads/routes and the API validator.
- [ ] **Step 4: Verify.** Run helper unit suite, inspect form-handler paths for guards, run existing safe focused master-data/admin smoke scripts only after inspecting their effects, and `git diff --check`. Record Next typecheck/build/DOM UAT as NOT_RUN if no supported Node 22 environment is available.
- [ ] **Step 5: Commit only task paths.** Commit as NetCTC in candidate branch without changing protected/dirty paths or pushing.
