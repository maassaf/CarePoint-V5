# CarePoint V4 — Telehealth financial clearance: candidate only

## Motivation and deployment hold

A confirmed telemedicine appointment with consent and device checks can currently obtain media access without verifying financial settlement. The candidate intercepts token issuance and consults durable payment and insurance records. The appointment status includes a financial clearance reason and only advertises canJoin when the same requirement is met.

**HOLD: do not deploy to Entorno-V4 yet.** On 2026-10-12 the V4 synthetic database has 243 confirmed TELEMEDICINE appointments and zero with paid invoices; enabling the gate would block practically all existing telemedicine UAT. Prepare non-destructive seeded financial acceptance cases and pass authenticated scenario tests first.

## Authoritative financial evidence

1. Confirmed TELEMEDICINE appointment, matching pricing snapshot and invoice across patient, provider, appointment, service, modality, currency and total.
2. A non-void/non-refunded invoice with no refund and fully paid patient responsibility, plus real matching payment receipts; do not trust a payment intent or a PAID flag alone.
3. Fully zero-priced snapshot and matching zero-priced invoice is the only no-payment/no-insurer exception.
4. If the insurer owes anything: active and effective patient-owned coverage; unexpired ELIGIBLE result with exact financial allocation; and a still-valid APPROVED prior authorization covering the insurer amount, or an explicit NOT_REQUIRED authorization. Insurer eligibility alone is never sufficient.
5. PENDING/FAILED payment, partially paid invoice, expired or denied approval, mismatched evidence, and missing records fail closed. Denial is audited before any room key decryption or access token issuance.

The candidate is read-only against invoices/insurance and requires no Prisma schema migration.

## Emergency safety

Current appointment schema lacks a durable, permissioned, medically reviewed telemedicine emergency exception. No service-name-based bypass, query flag or undocumented override is implemented. An explicit, role-restricted, auditable emergency authorization and clinical escalation path must be designed before deployment of this blocker so urgent care is not inappropriately obstructed.

## Release prerequisites

- Prepare isolated synthetic scenarios for paid, free, fully insured, paid copay, insufficient copay, refund, pending authorization and expired coverage, without resetting current datasets.
- Run patient and doctor authenticated join/status tests and confirm that denied requests never yield a usable media room token. Verify duplicate/idempotent requests and audit events.
- Confirm backend TypeScript build and Forgejo mandatory/full CI checks.
- Decide whether same-minute refunds/chargebacks require room admission revocation for five-minute access tokens.
- Publish via limited API-only rollout with rollback and preserve V3 and unrelated VPS services.
