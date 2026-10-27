# CarePoint V4 Runtime Refund Backport Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct refund reservation, safe same-key replay, and terminal-state integrity on the exact API code running in CarePoint V4 UAT (`21075b86`), without incorporating later unrelated changes.

**Architecture:** Work in the isolated `fix/v4-runtime-api-refund-backport-20261027` Git worktree created from `21075b86`. Port only the refund-method and reservation behavior already reviewed in PR #49. Reuse the existing Prisma model, Dockerfile base digest, and package lockfile; deploy only the API service with a new immutable image tag while keeping all other V4 and V3 services untouched.

**Tech Stack:** NestJS, Prisma/PostgreSQL, Node test runner, Docker Compose, Forgejo.

**Spec:** Approved option A (CarePoint V4 runtime-only financial backport); reference implementation reviewed in Forgejo PR #49, `c4a08dc742ac73fb900c7462b1869e5b3d846bc1`. This plan intentionally does **not** port unrelated scheduling, patient, or dependency changes.

## Global Constraints

- Preserve `main`, V3, all shared dependencies, current UAT data, and unrelated containers.
- Do not edit `.env`, `package.json`, `package-lock.json`, Prisma schema, or migration files.
- Do not use the generic full-V4 deployment script or synthetic-data reset.
- Preserve the original V4 API container image for immediate rollback.
- Pre-hotfix recovery tags: `recovery/v4-20261027-api-pre-hotfix-21075b86` and `recovery/v4-20261027-checkout-pre-hotfix-7f23e464`; both verified in Forgejo.
- No external PSP replay enabled by default; mock replay only after a 60-second stale-claim window.

## Review Focus

- Concurrent distinct keys cannot jointly reserve more than a captured payment.
- Reused key with mismatched amount or intent must fail before PSP side effects.
- Timeout retry preserves the original payload and has a bounded single in-flight claim.
- Terminal successes cannot be downgraded by a delayed PSP reply.
- A failed reservation or database serialization conflict cannot create a PSP call or a partial settlement.

---

### Task 1: Regression tests, RED

**Files:** Create `.ci/v4-refund-runtime-backport.test.mjs`, preserving the existing `.ci/v4-refund-claim-race.test.mjs` without replacement.

**Interfaces:** Exercise the *production* `refundPayment` method body through a narrow in-memory Prisma transaction model; fake only database and PSP boundaries, with explicit serializable scheduling.

- [ ] Add tests for two concurrent 70/100 refunds, PENDING capacity, duplicate replay, payload integrity, failed PSP, and terminal state.
- [ ] Run `node --test .ci/v4-refund-runtime-backport.test.mjs` against `21075b86`; observe a correct behavioral failure before implementation.
- [ ] Run the current baseline `node --test .ci/v4-refund-claim-race.test.mjs`; capture the baseline result.

### Task 2: Minimal refund backport, GREEN

**Files:** Modify only `services/api/src/modules/billing/billing.service.ts` (plus the test file from Task 1).

**Interfaces:** `refundPayment(AuthPrincipal, paymentIntentId, CreateRefundInput)` invokes `reserveRefund(intent, amountMinor, idempotencyKey, reason)` to claim serializably before contacting the gateway. `reserveRefund` returns `{ refund, claimed }`; callers that do not claim return the existing record. Persisted original reason is used for replay; only PENDING may be updated after non-success PSP replies.

- [ ] Port the reviewed reservation transaction with `Prisma.TransactionIsolationLevel.Serializable`, `P2002` collision handling, bounded `P2034` retry and 60-second CAS replay throttle.
- [ ] Preserve all unrelated refund, invoice, booking and payment code from `21075b86` unchanged.
- [ ] Run the new regression suite to GREEN and the existing refund tests; add edge-case checks if failures reveal missing guards.
- [ ] Run API typecheck/build and repository-relevant tests using the **unchanged** lockfile; record exact commands and results.
- [ ] Inspect `git diff --check` and a file-scope diff to prove no unrelated changes.
- [ ] Commit the isolated patch with English release documentation and exact change list.

### Task 3: Staged API image, deployment gate and verification

**Files:** Optional isolated deployment override outside the tracked repository; do not modify shared Compose or secrets.

**Interfaces:** Build the API target from the isolated branch with the original Dockerfile and pinned digest, without `--pull`; preserve the previous image and container configuration. Select only the API service via the currently active Compose override stack.

- [ ] Build and inspect new image; verify labels, dependency/image immutability, and no Prisma migration changes.
- [ ] Run safe API health and synthetic, isolated refund smoke tests (no real payments) before cutover.
- [ ] Capture pre-cutover API health, current image ID, and health of other V4/V3 containers.
- [ ] Update the V4 API service alone using an explicit override and `--no-deps`; do not invoke migrations or reset data.
- [ ] Verify post-cutover `/api/v1/health`, release label, refund safety and unchanged non-API containers; if any gate fails, restore the original API image and reverify.
- [ ] Report exact image, commit, tests, untouched services, and remaining follow-up work.
