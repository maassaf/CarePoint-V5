# CarePoint V4 — Scheduled transport financial evidence ledger (Issue #39)

**18 October 2026 — additive schema prototype; NOT deployed, no financial dispatch enforcement.**

## Objective
Extend the pure transport-clearance policy in PR #44 with durable relational storage for GROUND and AIR scheduled transport. This change intentionally adds **no billing API, gateway capture, user action, insurer provider integration or dispatch authorization**. Existing `MedicalTransportRequest` and emergency ambulance workflows must remain unchanged in live environments.

## Data model
- `TransportFinancialQuote`: versioned quote per medical transport request, mode, patient, currency, total, insurer share, patient share and expiry.
- `TransportFinancialInvoice`: unique invoice number and one invoice per quote; tracks patient amount paid/refunded, balance, status and insurer allocation. Relational and check constraints prevent negative or contradictory account balances.
- `TransportFinancialCapture`: one external PSP intent and one external receipt reference per capture, with gateway, currency, verified amount and time.
- `TransportFinancialRefund`: a distinct externally referenced verified refund against a capture, preserving evidence of partial refunds.
- `TransportFinancialInsuranceAuthorization`: external insurer authorization with status, amount, expiry and verified time.

Composite foreign keys enforce patient and transport-mode identity between quote and request; exact currency, total and insurer/patient allocation on invoice versus quote; patient/currency consistency on captures; matching currency for refunds; and matching patient for insurer authorizations. Unique version and external reference indexes protect against obvious duplicate records.

## Evidence
- PostgreSQL shadow marker `CAREPOINT_V4_UAT_SHADOW_REBASELINE_20261017`.
- Migration and `services/api/test/v4-transport-financial-ledger.shadow.sql` executed together within a single explicit transaction and rolled back at the end.
- PASS: creating all five record classes temporarily; valid card+insurance allocation; rejects negative invoice balance, more than one invoice per quote, allocation mismatch, repeated quote version, repeated external PSP intent, missing transport request, wrong quote patient/mode, wrong invoice currency, wrong invoice total or payer split, wrong capture patient, wrong refund currency, wrong insurance patient.
- Logs: `/opt/carepoint-v4/backups/uat-financial-rebaseline-20261017/transport-financial-ledger-sql-rollback.log`. Verification after rollback: `TransportFinancialQuote` and `TransportFinancialInvoice` are ABSENT, proving no schema persisted on shadow.
- Prisma schema validation, Prisma client generation, TypeScript compile results are separately recorded in `transport-ledger-prisma-build.log`.

## Security and financial gaps still to close
- These are storage models, **not evidence that a payment actually occurred**. Without a trusted gateway/insurer verifier, client/dispatcher-supplied data must not be inserted into verified-capture/authorization records.
- Need authorized immutable/append-only journal and source signature verification, invoice state transitions, transactionally consistent reconciliation, refund limits across multiple rows, currency and quote revision handling, provider payouts, insurer adjudication and coverage revocation.
- Need a shared transactional or database-enforced gate on **all** transport assignment/dispatch/EN_ROUTE/TRANSPORTING/completion write paths; an application-only policy helper is insufficient.
- Need audit events, security permissions, source-specific idempotency and retries, dispatch exception policy for emergencies, full CI, browser/mobile UAT and rollback rehearsal before enabling or deploying.
- Depends on PR #44 foundation and should remain **unmerged and unapplied** until these gates are designed and passed.

This branch changes only code, Prisma source and a migration file; **no live V3/V4 or Forgejo primary branch modifications**.

## Prisma schema parity check
The initial PR #45 migration defined composite PostgreSQL FKs without declaring their corresponding Prisma `@relation` fields. The follow-up correction defines inverse and owning relations for all quote/request, invoice/quote, capture/quote, refund/capture and insurance/quote links. It adds a corresponding unique composite index for the one-to-one invoice relation, preserving the existing single-invoice-per-quote rule. Prisma `validate`, Prisma client generation and TypeScript compile PASS; all 14 PostgreSQL shadow tests still PASS with explicit `ROLLBACK` and the database left stopped. This reduces schema drift when future Prisma migrations are generated.
