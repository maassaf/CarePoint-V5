# CarePoint V4 — D1 durable refund reservation and read-only review

**Decision:** D1 approved by the project user on 2026-11-14. **Branch:** `policy/v4-d1-refund-capacity-20261114`. **Deployment status:** NONE (source-only, isolated).

## Required operational semantics

A payment intent can have refunds issued by different authorized finance roles. A distinct-key concurrent pair **must not** refund more than the captured amount, and a timeout cannot trigger an unsafe second PSP operation.

`services/api/src/modules/billing/refund-reservation.ts` uses a Serializable database transaction, takes a row-level lock on the original captured payment, verifies the captured status/currency, checks idempotency binding (amount, reason, source), aggregates all `PENDING` plus `SUCCEEDED` refunds against captured capacity and commits the new `PENDING` reservation **before** contacting any PSP. An existing idempotency key is returned without another PSP call, even for previously failed refunds; only a newly authorized command with a different key may request additional verified capacity. Serialization conflicts are retried at the reservation layer, not on external PSP operations.

`services/api/src/modules/billing/billing.service.ts` preserves `PENDING` and reserved capacity after errors, timeouts, or uncertain `EXTERNAL_PSP` statuses. A simulated `MOCK_PSP` remains the only currently accepted synchronous settlement source. Real PSP result verification, authenticated lookup/webhook signing, cancellation and reversal are **NOT implemented** absent the specific contract. No automated releases or external refunds are activated. Invoices preserve paid history after partial refunds; the `REFUNDED` status is reserved for the verified full-paid threshold.

## Finance Admin visibility (no automatic release)

`services/api/src/modules/admin-finance/admin-finance.module.ts` aggregates pending **and** successful reservations without truncating refund history for remaining-capture calculations. The Admin workspace now has a `refundReviews` queue of oldest pending refund records, a `refundsAwaitingReview` count and a PHI-neutral minimal projection. `apps/admin/components/FinanceOperations.tsx` adds a localized EN/ES/FR/AR **read-only** Refund Review tab. It shows the pending reservation, currency and provider, but **never** retry, settle, release, disclose patient details or expose gateway secrets.

## Verification and release limits

- Synthetic, source-extracted refund reservation + Admin review business tests verify over-reservation denial, retries, idempotency, pending/settled aggregation and no mutable PSP actions. They are not real PostgreSQL/UAT evidence.
- Source suite / TypeScript verification outcomes are documented in VPS validation logs; repeat the complete checks after the last source modification.
- Await an **isolated disposable PostgreSQL** run for concurrent reservations, cross-role consistency and ledger identity. The previous prior-branch integration fixtures are **not evidence** that this new commit passed.
- The 8 FIN-NEG policy cases remain NOT UAT PASS, as do the 52 selected clinical UAT cases and `PRIMARY_READY=false`.
- D2 must not be enabled before the real PSP-specific authenticated status API, signature checks, idempotency retention, error semantics, amount/currency binding, concurrency, retries and manual operator sign-off have been reviewed. D1 is the fallback.
- No existing V3/V4 services, live payment accounts, production PSP, secrets, data or deployment have been modified.
