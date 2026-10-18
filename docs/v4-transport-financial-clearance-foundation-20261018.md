# CarePoint V4 — Transport payment clearance foundation (#39)

## Scope and source inspection — 18 October 2026
- **Scheduled ground/air requests** use `MedicalTransportRequest` in `services/api/prisma/transport.prisma`, with `REQUESTED → ASSIGNED → EN_ROUTE → ARRIVED → TRANSPORTING → COMPLETED`.
- **Emergency Ambulance** uses a distinct `EmergencyRequest` / dispatch workflow. Emergency handling must not be blocked by a scheduled-transport billing policy; emergency billing and any authorization exceptions require their own approved safety design.
- `MedicalTransportRequest` has no direct invoice, payment intent/receipt, quote version, insurer authorization, copay, or charge reconciliation linkage. Existing appointment `Invoice.appointmentId` cannot simply be reused as `transportRequestId`.

## Actual write paths requiring complete enforcement
1. `transport/transport.module.ts`: `assignProvider` handles operations assignment and provider self-accept; `providerUpdate` advances EN_ROUTE, ARRIVED, TRANSPORTING, COMPLETED.
2. `transport/transport-dispatch.module.ts`: route and assignment/resource changes; check the state transitions there before deployment.
3. `transport/transport-advanced-lifecycle.module.ts`: ETA/destination and advanced status-related updates.
4. `other-provider-workspace/provider-field-jobs.module.ts`: provider-field service completion can mark a medical transport `COMPLETED`.
5. `provider-workflow/provider-workflow.service.ts`: provider can reject an assignment back to `REQUESTED`.
6. All administration, command-center, smart-dispatch, mobile, bulk/background and direct DB flows must be regression-audited for bypasses. An API-only check on `assignProvider` is not sufficient.

## Pure decision policy (implemented, not wired into dispatch)
`services/api/src/modules/transport/transport-financial-clearance.policy.ts` accepts only **billing-verified** transport quote, receipt and insurer evidence (never raw patient/provider claims). It fails closed for:
- missing or expired price snapshot, request/patient/mode mismatch, invalid quote version or currency;
- any inconsistent allocation between full price, insurer responsibility and patient responsibility;
- missing, failed, pending, duplicate, mismatched, wrong-currency or refunded PSP receipts, underpayment and overpayment;
- no insurer authorization, denied/expired/revoked coverage, insufficient coverage or missing patient copay;
- cancelled/completed requests and zero-price service without a distinct documented waiver policy.

It supports *proof calculation* for a card-funded service, fully approved insurer-funded service, and partially insured service with exact copay; it is **not** a payment processor or permission grant.

### Tests
`services/api/test/v4-transport-financial-policy.test.cjs` covers 27 positive/negative cases for GROUND and AIR, SAR pricing, card receipt, insurance, copay, mismatched identity, expiry, refunds, duplicate intents and zero amount.

## Required implementation before enabling scheduled dispatch
1. Design a separate, versioned `TransportQuote` + `TransportInvoice` with patient, mode, currency, total, payer shares, insurance policy and provider, and idempotent settlement states tied by foreign keys to `MedicalTransportRequest`. Do not persist financial proof as unaudited booleans.
2. Capture genuine PSP-verified receipts and insurer authorization responses with signed/durable source identifiers and expiry. Provider/dispatcher accounts must have no write access to those records.
3. Serialize assignment/dispatch and financial reconciliation under a shared request row lock **and** a durable database guard against updates from alternative service modules. Test authorization withdrawal, payment capture, refunds and concurrent cancellations.
4. Provide explicit emergency-handling exclusions, audit trail, safety SLA and an approved break-glass policy if needed, without representing unpaid routine journeys as cleared.
5. Integrate eligible transport tariffs, ground/air and equipment pricing, cancellation rules, refunds, role authorization, patient checkout and translated UI. Enforce the same decision on mobile.
6. Run PostgreSQL shadow mutation tests, 234-step UAT (relevant transport subset and regressions) and the mandatory Forgejo gates before merging or deploying.

### Current gate
**NOT FINANCIALLY CLEARED / NOT ENFORCED** in deployed V4: the pure policy has no producer of verified transport quote/receipt/insurance evidence and is deliberately **not called by dispatch**. Adding this helper alone does not make any paid transport safe. No transport payments or dispatch were performed by this change; V3/V4 live databases remain intact.

Related: #38 core appointment billing, #40 REQUESTED expiry, #41 immutable notification history.
