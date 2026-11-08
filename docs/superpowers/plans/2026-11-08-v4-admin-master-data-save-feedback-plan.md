# Admin Master Data Save Confirmation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep localized Saved visible after successful catalog refresh without masking refresh failures.

**Architecture:** Parameterize the existing internal `load` routine with an optional post-refresh success message. Save handlers pass the message after a successful mutation; default calls preserve current clearing behavior. Error handling stays in `load`.

**Tech Stack:** Next.js TSX/React; standalone Node18 source-only contract.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-admin-master-data-save-feedback-design.md`

## Global Constraints

- Work only in linked isolated worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, using exclusively VPS SSH Gateway plugin node `vps-limited`.
- Do not read or edit `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`, or `.github/workflows/v4-test.yml`.
- Preserve V3, services, main, unrelated changes, save validation, request payloads and redirects. No push/merge/deploy/npm install, no `.env`; author/committer `NetCTC <netctc@gmail.com>`.
- Admin full Node22 build/DOM UAT NOT_RUN on Node18 VPS; source contract must be clearly labeled limited.

## Review Focus

- Both Save handlers preserve success after successful refresh.
- A successful mutation followed by refresh failure produces an error, not success.
- Initial load or activation toggle still clears previous message.
- Existing mutation/auth/backend error flow is unchanged.
- Saved confirmation remains translated via existing locale `t.saved`.

---

### Task 1: Post-refresh save confirmation

**Files:**
- Modify: `apps/admin/app/master-data/page.tsx` in `load`, `saveSpecialty`, `saveCategory`.
- Create: `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs`.

**Interfaces:**
- Consumes: existing `load`, `request`, `setMessage`, `t.saved`, catalog setters, mutation handlers.
- Produces: `load(successMessage = "")` with success published in successful refresh branch only.

- [ ] **Step 1: Write failing regression guard** checking the actual `load` and both Save handler source contracts: default clear, success message only after successful list reads and updates, errors retained in catch, both save paths call `load(t.saved)` and do not pre-set Saved.
- [ ] **Step 2: Run RED.** `node apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs` fails because current Save handlers have success cleared by `load`, not due to test syntax/setup.
- [ ] **Step 3: Implement minimal change.** Add optional success message to `load`; after both successful catalog assignments set success if supplied, leave existing catch intact; replace both save sequences with `await load(t.saved)` and retain default calls by mount/toggle.
- [ ] **Step 4: Run GREEN and focused safe adjacent checks.** Rerun new smoke, label-validation `node --test` helper suite, and existing inspected safe admin source checks. Run scoped `git diff --check`. Record Node22/React UI UAT NOT_RUN.
- [ ] **Step 5: Commit exactly two authorized paths** as NetCTC; independent review follows.
