# Admin Audit Export BFF Regression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add runnable mock-based evidence that distinguishes the Admin export BFF's local and upstream 401 responses while preserving successful CSV download contracts.

**Architecture:** Use a dependency-free Node18 test harness with narrow, checked TypeScript source extraction and isolated VM execution of the actual BFF logic. Inject synthetic stubs for Next response construction, cookies, admin validation/refresh, backend fetch, bounded readers and no-store policy.

**Tech Stack:** Existing Next TypeScript source; Node 18 `node:test`, `node:assert/strict`, `node:vm`, `node:fs` and native `Response`.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-fifteenth-wave-admin-audit-export-bff-design.md`

## Global Constraints

- Create only `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`. Do not modify production source or existing tests.
- Never read `.ci` contents, the three known dirty paths, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, or secrets.
- VPS operations exclusively via installed VPS SSH Gateway, worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`.
- No dependency install, Docker, sudo, database, real network, credentials, push, merge, deploy or release approval.
- Preserve exact local vs upstream 401 semantics and existing binary response headers. Do not claim runtime Next/IAM/UAT certification.

## Review Focus

- Missing cookies do not trigger backend fetch and clear cookies.
- Validation rejection with refresh rejection stays local 401 and never forwards an expired token.
- Upstream 401 after valid access is not mislabelled local; bounded error message and cookie clear are preserved.
- Rotated tokens are forwarded and written only in the correct success/failure branches.
- Successful bytes, forwarded/default download headers, and fixed security/cache headers preserve their documented values; simulated bounded-reader rejection fails safe as 502.

---

### Task 1: Executable Admin BFF branch coverage

**Files:**
- Create: `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`

**Interfaces:**
- Consumes actual source exports `forwardAdminBinary(request, path, options)` and internal `resolveAdminAccess(request)`, plus actual route `resolveAuditDownload` where safe extraction permits.
- Produces a deterministic `node:test` suite with the eight synthetic scenarios specified in the design. Never executes a reimplementation of the proxy decision logic.

- [ ] **Step 1: Harness safety first.** Read only `apps/admin/lib/admin-api.ts` and allowed B6 route source, enforce unique ordered function boundaries and a narrowly checked TypeScript syntax transformation. Initialize an isolated VM with mock functions and spies; assert that only the expected code is executed and no real fetch or cookie persistence is available.
- [ ] **Step 2: Add eight mocked behavioral cases** for signed-token route, local missing-auth 401, failed-refresh 401, upstream 401, successful CSV binary/headers, successful refresh token rotation, malformed upstream error JSON following rotation, and bounded-byte reader 502. Assert exact export-fetch call counts (authentication validation/refresh are separate mocks) and cookie action order. Include invalid ID/token bounds and one omitted-optional-field case in route test.
- [ ] **Step 3: Run focused test and syntax check:** `node --check apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` then `node apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`. Expected 8/8 PASS with no live calls; if actual source mismatch blocks safe extraction, stop rather than loosen the harness arbitrarily.
- [ ] **Step 4: Run existing clean source contract:** `node apps/admin/scripts/v2-b6-operations-smoke.mjs`, plus `git diff --check --no-index /dev/null apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` (exit 1 for a valid new diff; reject whitespace warnings). Document that only synthetic, not real Next, tests ran.
- [ ] **Step 5: Independent spec and quality/security review.** Root stages and commits only the exact new test path after clean review. Keep three unrelated user-dirty files and deployment untouched.
