# Ambiguous Refund Recovery Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans task by task, with test-driven development and one final review. Steps use checkbox syntax.

**Goal:** Safely recover ambiguous V4 refunds in UAT without double PSP submission or releasing reserved capacity.
**Architecture:** Keep the existing serializable `reserveRefund` helper and add a throttled compare-and-set claim for aged PENDING duplicates. Replay the original persisted PSP request under a strict non-production opt-in, settling through the existing idempotent ledger.
**Tech Stack:** NestJS, Prisma/PostgreSQL Serializable transactions, Node test harness, Forgejo CI.
**Spec:** `docs/superpowers/specs/2026-10-27-v4-refund-ambiguous-recovery-design.md`

## Global Constraints
- Preserve recovery tag `recovery/v4-20261027-uat-pr49-d11de9b7` and three earlier tags.
- Modify only `uat/v4-refund-reservation-cap-20261026`; no V3, main, entorno-v4, Docker or LIVE mutation.
- Provider replay disabled by default for external and in production.
- Never release an ambiguous refund, change the idempotency key, or omit saved fields on replay.
- Keep original captured-amount cap, Serializable isolation, P2034 retry behavior, and terminal refund ledger intact.

## Review Focus
- A timeout after PSP success with no local response: reservation recovers without a second monetary refund.
- Two stale same-key retries competing: only one wins the local claim.
- A retry with a changed reason: original payload is replayed to prevent PSP conflict.
- A different-key refund while PENDING: cap remains enforced.
- External provider without verified idempotency: replay remains disabled.

---

### Task 1: Recovery tests and refund retry claim

**Files:**
- Modify: `.ci/v4-refund-claim-race.test.mjs`
- Modify: `services/api/src/modules/billing/billing.service.ts`

**Interfaces:**
- Consumes `BillingService.refundPayment`, `BillingService.reserveRefund`, Prisma `PaymentRefund.updatedAt`, existing PSP adapter.
- Produces a recovery-aware reservation claim and same-key retry semantics without changing the public API.

- [ ] **Step 1: Write failing tests** for timeout then age-adjusted same-key retry, immediate duplicate not replayed, and two concurrent stale retries only one claim; assert one persisted reservation and original captured cap.
- [ ] **Step 2: Run RED:** `node --test .ci/v4-refund-claim-race.test.mjs`. Expected: the new behavior tests FAIL (the current code simply returns PENDING).
- [ ] **Step 3: Implement minimal code**: a constant 60000ms delay; when duplicate PENDING and replay policy allows, claim under the existing Serializable transaction by compare-and-set on `updatedAt` via `updateMany`; P2034 retries. Return `claimed:true` to the single winner only. For replay, send persisted `reason`, amount and key; preserve terminal fast paths.
- [ ] **Step 4: Run GREEN:** the same test plus `node --test .ci/v4-refund-reservation-cap.test.mjs` PASS. Then run other financial tests.

### Task 2: Provider policy and terminal/reconciliation cases

**Files:**
- Modify: `.ci/v4-refund-claim-race.test.mjs`
- Modify: `services/api/src/modules/billing/billing.service.ts`
- Update: `docs/superpowers/specs/2026-10-27-v4-refund-ambiguous-recovery-design.md` only for validated rulings.

**Interfaces:**
- Consumes the Task 1 claim and `PaymentGatewayService.name(): MOCK_PSP|EXTERNAL_PSP`.
- Produces a private replay predicate requiring `PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED=true` and non-production for external, preserving current defaults.

- [ ] **Step 1: Write failing tests** for default external replay-off, explicit UAT opt-in, production external deny, saved reason replay, SUCCEEDED/FAILED no replay, failed replay leaving PENDING with renewed throttle.
- [ ] **Step 2: Run RED:** `node --test .ci/v4-refund-claim-race.test.mjs`. Expected: new tests FAIL against current implementation.
- [ ] **Step 3: Implement minimal policy and status handling** without schema or gateway contract changes. Do not disable audit or lock gates.
- [ ] **Step 4: Run GREEN:** source financial suite PASS; test the simulator's existing `refund-cap.test.cjs` in an isolated process if feasible.

### Task 3: Verification, evidence and PR handoff

**Files:**
- Add: `docs/superpowers/plans/2026-10-27-v4-refund-ambiguous-recovery-results.md`
- Retain: no changes to unrelated apps or deployment.

**Interfaces:**
- Consumes Tasks 1-2 and CI; produces reproducible rollback/verification evidence.

- [ ] **Step 1: Run** full API/Admin, source/compiled contract suites, `npm audit`, lock digest, builds and `git diff --check` inside isolated CI-like Node 22 environment. Expected: PASS; record any outstanding external integration scripts.
- [ ] **Step 2: Record** exact test counts, constraints, committed SHA and rollback tag. Expected: no claim of live testing or CodeQL execution.
- [ ] **Step 3: Commit** changes only in the isolated branch after verification; request independent code review; address Critical/Important findings through RED→GREEN.
- [ ] **Step 4: Push** to existing PR #49 only after review/verification; await Forgejo CI and do not merge or deploy yet.
