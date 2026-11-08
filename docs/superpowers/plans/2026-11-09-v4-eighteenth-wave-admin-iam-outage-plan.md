# V4 Admin IAM Outage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Return a safe 503 without changing cookies or contacting the resource backend when admin IAM validation or refresh is unavailable.

**Architecture:** Make `resolveAdminAccess` return a discriminated authenticated/unauthenticated/unavailable result. Classify only `AdminAuthError` status 503 at each IAM boundary and have both forwarders respond to unavailable before cookie changes or resource fetching; leave all other paths unchanged.

**Tech Stack:** Existing admin TypeScript BFF, Node 18 built-in test and VM APIs; no package installation or compilation.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-eighteenth-wave-admin-iam-outage-design.md`

## Global Constraints

- Execute only in isolated linked worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`; verify both before editing.
- No push, deployment, merge, npm, TypeScript compiler, Flutter, or direct SSH. Implementer must not stage or commit; the root controller may exact-path commit after independent review and verification.
- Do not read any `.ci` contents, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, or `.env`.
- Do not read, edit, or stage `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, or `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.
- Preserve the existing same-origin gate, 401/cookie-clearing behavior, successful refresh and rotation, backend failures, and 403 behavior. Documents must be English.

## Review Focus

- Validation 503: both forwarders return safe no-store JSON, mutate no cookies, and perform neither refresh nor resource fetch (Task 1).
- Refresh 503 after expired validation: both forwarders preserve cookies and perform no resource fetch (Task 1).
- Successful refresh: both forwarders still rotate cookies and forward the resource request (Task 1).
- Missing credentials and ordinary unauthorized validation: existing 401 and clearing behavior remain intact (Task 1).
- Same-origin rejection, backend failure, and 403: existing response and ordering remain intact (Task 1).
- Ordinary `Error`, structural `{status:503}`, and typed non-503 rejection: not misclassified as IAM unavailable (Task 1).

---

### Task 1: Classify IAM outages and verify both forwarders

**Files:**
- Modify: `apps/admin/lib/admin-api.ts`
- Modify: `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`
- Create and test: `apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs`

**Interfaces:**
- Consumes: existing `validateCarePointAdmin`, `refreshCarePointAdmin`, `AdminAuthError`, cookie and response helpers, and existing exported `forwardAdminJson` and `forwardAdminBinary` signatures; inspect their actual definitions before choosing concrete types.
- Produces: `resolveAdminAccess` with an explicit discriminated result representing authenticated access (including existing token/rotation data), unauthenticated access, or IAM unavailable. Both existing forwarders consume it without changing their public signatures.

- [ ] **Step 1: Verify the execution target and inspect only allowed source.** From the candidate worktree run `git rev-parse --show-toplevel` and `git branch --show-current`; stop unless they match the global constraints. Inspect `apps/admin/lib/admin-api.ts`, the actual definition of `AdminAuthError` and the existing audit-export harness. Confirm the 503 status field, class identity, response helper and exact source-transform signature; if the stated assumptions differ, stop and resolve the design before edits. Do not inspect forbidden files.

- [ ] **Step 2: Write a failing actual-source VM test.** Create the named new script with Node built-ins only. Load and transform the actual BFF source with explicit, checked replacements; inject controlled IAM functions, matching `AdminAuthError` constructor identity, cookies, same-origin and resource-fetch doubles, rather than directly importing the application graph. Extract the checked existing `noStore` function from `admin-auth.ts` with exact type erasures, so assertions verify actual response cache/security headers. Support both exact known pre-change and post-change `resolveAdminAccess` TypeScript signatures, or update one narrow shape-aware erasure as implementation proceeds—never use a broad regex stripper. For *each* forwarder, assert: validation 503 with both access and refresh cookies yields status 503 **without attempting refresh**; refresh-only 503 and expired validation followed by refresh 503 also yield 503; all outage results have generic JSON without injected secret text, no-store headers, zero cookie set/delete operations or Set-Cookie header, and zero resource fetches. Also assert valid token forwarding, successful refresh and rotation, missing credentials and ordinary unauthorized 401/clearing, same-origin rejection before IAM/resource fetch, and unchanged 403 and backend-failure outcomes. Ordinary thrown `Error`, structural `{status:503}`, and typed non-503 (including refresh failure) must retain their existing non-outage behavior. Compare preservation cases to existing behavior, not invented statuses. Fail if any expected source replacement fails or matches more than once.

- [ ] **Step 3: Confirm the new test fails for the intended bug.** Run `node apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs`. Expected: failure because an IAM 503 currently becomes a 401 or mutates cookies, not a source-transform or harness setup error. Repair harness setup before proceeding if necessary.

- [ ] **Step 4: Implement the narrow result change.** In `apps/admin/lib/admin-api.ts`, change `resolveAdminAccess` to the discriminated result above. At validation and refresh catches classify only `error instanceof AdminAuthError && error.status === 503` as unavailable; retain existing handling for all other errors. In each forwarder, branch on unavailable before any cookie mutation or resource fetch and return a generic JSON 503 with the existing no-store mechanism. Keep the same-origin gate and all other outcomes unchanged. Confirm the actual error property and helper names in Step 1 rather than inventing them.

- [ ] **Step 5: Adapt the existing synthetic harness.** In `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`, update the exact TypeScript erasure for the changed `resolveAdminAccess` signature and inject a local `AdminAuthError` constructor into the source VM, matching the production class's status/constructor semantics. Its existing ordinary `Error` rejection scenarios must remain ordinary 401 outcomes, not ReferenceErrors. Retain existing assertions, make a nonmatching transform fail explicitly, and do not replace tested source logic with a handwritten implementation.

- [ ] **Step 6: Verify both harnesses.** Run `node apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs` and `node apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`. Expected: both exit 0 with all assertions passing. If either fails, diagnose and rerun both after correction.

- [ ] **Step 7: Review the bounded diff.** Run `git diff -- apps/admin/lib/admin-api.ts apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` and inspect the new test directly. Verify both forwarders, no sensitive error disclosure, no outage-path cookie writes or resource fetch, and no unauthorized scope. Do not stage or commit as implementer; report the two test results and any remaining class-identity or runtime risk to the root controller for independent review and an exact-path commit.
