# V4 Security Audit Filtered Pagination Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep the Security Audit Stream's filtered event cards on the same valid page shown by its pagination controls after refresh.

**Architecture:** Derive one effective event page from filtered event count inside `SecurityOperations`. Reuse the existing `clampPage` helper and pass that page consistently to both rendering consumers, without altering the shared pagination helper.

**Tech Stack:** React/Next.js TypeScript TSX; dependency-free Node.js `node:test` source-contract tests.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-security-audit-filter-pagination-design.md`

## Global Constraints

- Work only in isolated `candidate/v4-ci-admin-otp-catalog-20261107`; never alter V3, production, deploy, services, or database.
- Use VPS SSH Gateway `vps-limited` exclusively for all VPS file/command actions.
- Do not read or edit `.github/workflows/*`, the restricted release ledger, or the three pre-existing dirty files.
- No `.env` delivered; no new configuration required.
- Code and documentation are in English; Git commit author `NetCTC <netctc@gmail.com>`.
- No push, merge, or branch protection change.

## Review Focus

- Filtered count drops from 25 to 12 after refresh while state remains page 3: cards and pager must show page 2/2.
- Filtered count stays 25: page 3/3 must retain the last five records.
- Zero matching events: existing empty state and valid 1/1 pager remain.
- New filter changes: existing effect resets page to 1.
- Responsive cards and the exact ten-per-page contract remain intact.

---

### Task 1: Event pagination consistency

**Files:**
- Modify: `apps/admin/scripts/v4-security-audit-two-column-smoke.mjs`
- Modify: `apps/admin/components/SecurityOperations.tsx`

**Interfaces:**
- Consumes `clampPage(page:number,total:number,pageSize:number):number` from `AdminPagination.tsx` (already imported).
- Produces local `safeEventPage:number`, used by `paginateItems(filteredEvents, safeEventPage, pageSize)` and `<AdminPagination page={safeEventPage} ... total={filteredEvents.length} />`.

- [ ] **Step 1: Add a failing source-contract test.** Keep existing two-column, responsive and ten-item tests. Assert a derived `safeEventPage` based on `filteredEvents.length`, assert both event slicing and pager consume it, and assert the old raw-page event slice is absent. Name the new test `security audit event cards and pager use the filtered effective page`.
- [ ] **Step 2: Run RED.** Run `node --test apps/admin/scripts/v4-security-audit-two-column-smoke.mjs` from repo root. Expect one assertion failure due to absent `safeEventPage`; unrelated tests must remain green.
- [ ] **Step 3: Minimal implementation.** In `SecurityOperations.tsx`, after `filteredEvents` is declared, derive `const safeEventPage=clampPage(eventPage,filteredEvents.length,pageSize);`; replace only the event card slice page and the event `AdminPagination` page prop with `safeEventPage`.
- [ ] **Step 4: Run GREEN.** Repeat the Node test and confirm all tests pass. Inspect `git diff --check` and exact file diff. In this environment, report full React/Node22/browser UAT as NOT_RUN, not PASS.
- [ ] **Step 5: Commit isolated change.** Stage only the two named files, with `git -c user.name=NetCTC -c user.email=netctc@gmail.com commit -m "fix(admin): clamp filtered security audit page"`. No push.
