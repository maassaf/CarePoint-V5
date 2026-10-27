# CarePoint V4 — Ambiguous Refund Recovery Design (2026-10-27)

## Intent
Recover refunds left `PENDING` when a PSP timeout, lost HTTP response, delayed processing or API restart separates a committed reservation from its gateway result. Maintain the invariant that manual and automated refund requests together never exceed captured funds.

## Verified baseline
- The API contains one `paymentRefund.create`, inside `BillingService.reserveRefund` using Serializable isolation, and one `payments.refund` caller.
- The simulator's POST `/v1/refunds` persists idempotency keys and replays the original result for an identical body, including after its restart. Changed bodies under one key return 409.
- Prisma `PaymentRefund` already stores `status`, `idempotencyKey`, `reason`, `gatewayRefundRef`, `createdAt` and `updatedAt`. No database migration is required.
- No generally supported external GET-refund-status contract exists yet.

## Approaches
1. Automatically free PENDING reservations after a timeout: rejected; the PSP might already have refunded, so freeing funds could permit over-refunding.
2. Require an immediate new cross-PSP GET refund-status API: deferred; unsupported by the current external contract and simulator.
3. **Selected:** cautious opt-in replay of the original POST under the exact stored idempotency key, amount, currency and reason. Use a Serializable compare-and-set claim to throttle and exclude competing same-key retries; never infer FAILED from transport ambiguity.

## Functional rules
1. New requests reserve PENDING before any PSP call, as in PR #49.
2. Existing SUCCEEDED/FAILED reservations return the terminal row without resending.
3. Existing PENDING younger than 60 seconds returns PENDING without external work.
4. For an aged PENDING row, one caller can advance `updatedAt` using a Serializable compare-and-set update and retry with the persisted payload; losing callers return the row without a PSP call.
5. Provider replay is available for MOCK_PSP in tests, or EXTERNAL_PSP only when `NODE_ENV !== production` and `PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED=true`. External replay defaults off.
6. PSP SUCCEEDED settles through the existing idempotent ledger, FAILED marks the reservation failed, PENDING stays reserved. Unknown/transport errors leave the reservation PENDING and another retry must wait.
7. The existing 3-attempt P2034 transaction retry, P2002 unique-key handling, payment-intent authority checks and refund capacity cap remain unchanged.
8. A retry using the same key with changed reason must still replay the original persisted reason; changed amount or intent remains a 409.
9. Late PSP PENDING/FAILED results must not downgrade a refund already SUCCEEDED: non-success writes use a conditional PENDING-only update, then return the persisted current status.

## Out of scope
No real-money/LIVE mode, automatic worker, speculative capacity release, shared VPS image upgrade, schema migration, simulator modification, or deployed Docker change. Production PSP enablement awaits documented idempotency guarantees and retention window.

## Verification
- New verified rollback tag: `recovery/v4-20261027-uat-pr49-d11de9b7` → `d11de9b76561f1d7ace789f4c21e5919dc2997e7`.
- RED→GREEN tests for lost reply, immediate and stale retries, concurrent claim, disabled external, persisted payload, terminal statuses and cap.
- Isolated full Node/Flutter, npm audit and Forgejo gates; CodeQL skipped must not be counted as run.
- No merge/deploy until review and full CI.
