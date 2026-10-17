# CarePoint V4 — Financial booking state machine, UAT 2026-10-17

## Scope and safety
Isolated branch `fix/v4-financial-state-machine-20261017` starts from the exact deployed V4 commit `953dc805`. Never deploy to V3 or unprotected main. Preserve identities, professionals, roles, services, coverage and availability rules.

## Defect and change
- Existing `Release1ContextualBookingService.book` and `SchedulingService.book` created appointments as `CONFIRMED`, even if invoice was unpaid. The prior UAT MED-T01 booking created `c38b0908-dba9-4f15-9d8c-32463797705c` with CONFIRMED while the invoice was open.
- Both creation routes now use `REQUESTED`.
- `confirmRequestedAppointmentIfCleared` evaluates the existing fail-closed, cross-modality financial evidence policy against a projected `CONFIRMED` status. No appointment is changed until price snapshot, invoice accounting, receipts, insurance eligibility, active policy, prior authorization and pending refund checks are coherent. Atomic, idempotent SQL update `REQUESTED → CONFIRMED` occurs in the settlement transaction.
- Insurance eligibility and prior authorization endpoints request the same confirmation check. Repeated payment callbacks cannot repeat status promotion.
- PRE-visit questionnaires now dispatch only after the first confirmed financial transition, not on a pending booking.
- GET telehealth status for a `REQUESTED` booking exposes `APPOINTMENT_NOT_CONFIRMED` and `canJoin=false` without creating a LiveKit room. Consent, readiness and join endpoints remain limited to `CONFIRMED`; separate care-start financial gates remain active.
- Existing APPOINTMENT_FINANCIALLY_CONFIRMED audit event records first transition.

## Evidence obtained
- Snapshot: `/opt/carepoint-v4/backups/uat-financial-rebaseline-20261017/postgres-v4-before-financial-rebaseline.dump` (pg_restore -l checked; SHA file adjacent), approx. 13MB, 5412 appointments, 513 users.
- Compiled a staging API image, `carepoint-v4-api-financial-state-uat:20261017` (one initial build failed TypeScript on concurrent settlement return, then fixed and compiled). Latest source addition of questionnaire dispatcher was type-checked separately.
- PostgreSQL shadow clone, independent network, no public port: 5412 restored appointments, 513 users.
- Atomic confirmation integration test on shadow: 6 assertions, rolled back after test.
- Shadow selective reset used FK closure from Appointment+Invoice (54 tables); validated equality of ID hashes and counts for User, PatientProfile, Provider, Service, AvailabilityRule, InsuranceCoverage. Counts preserved 513/322/188/157, with 74880 availability slots. Cleared 5412 appointments and invoices; recalibrated 1209 slot counters.
- Shadow seeded 6 cases: unpaid REQUESTED/OPEN; card approved CONFIRMED/PAID; declined REQUESTED/OPEN; processing REQUESTED/OPEN; full insurance (0 patient / 15500 insurer) CONFIRMED/PAID; insurance+copay (4650 patient / 10850 insurer) CONFIRMED/PAID. All assertions passed.
- Financial clearance + telehealth join tests: 17/17 passing. Fixed old test fixture missing explicit `pendingRefundCount=0` (did not loosen engine).
- TypeScript type-check passed with module integration in isolated worktree.

## Not completed / blockers before deployment
- V4 public API is **NOT yet updated** and V4 live DB **NOT reset**. These operations must wait for full CI, regression contracts and promotion from Forgejo.
- 234-step UAT still needs replay with user-provided test account credentials and real browser/media evidence. Previous PASS/FAIL reports remain historical.
- Inspect notification, accounting, refund, cancellations, expirations, rescheduling, transport-specific financial rules, and care-start workflows with end-to-end regressions.
- Adapt rich-data generator. The legacy `db:test-rich-reset` issues broad TRUNCATE CASCADE and recreates identities; **DO NOT RUN IT ON LIVE V4** if preserving users/profiles.
- Do not classify an unpaid historical appointment as valid merely from `CONFIRMED`. Historical confirmations require deletion/regeneration or supervised reconciliation after activation.
- For rollback restore backup to controlled database, restore previous container image/release, and keep transaction/audit/CI evidence.

## Safe promotion sequence
1. Forgejo PR CI and security/lockfile/financial/E2E checks.
2. Build immutable V4 release images, snapshot Compose, database and SHA again.
3. Deploy candidate to an independent preview connected to the shadow DB; run payment, insurance and webhook recovery tests. Do not reuse any live V3/V4 port.
4. Pin V4 API release and health/ready checks; stop UAT writes during reset; selective reset with explicit environment protection and full audit; keep identities/catalogs unchanged.
5. Regenerate synthetic operational data from the new workflow, not by manufacturing CONFIRMED invoices with unpaid balances.
6. Re-execute all 234 UAT steps, keeping BLOCKED until actual evidence exists, then promote through Forgejo gates and update V4.


## Additional controlled regression evidence (continued 17-10-2026)
- Six shadow PostgreSQL denial tests PASS and fully rolled back: missing payment receipt; partially settled balance; wrong receipt currency; denied insurer authorization; expired prior authorization; cancelled appointment. Test script stored under the backup folder as `shadow-financial-denial-regressions.cjs`.
- Existing policy and telehealth contractual tests remain **17/17 PASS**, and latest branch TypeScript check **PASS**.
- Eligibility and prior authorization now re-run financial confirmation on **idempotent replay** of already-persisted positive evidence. This allows recovering if the request persisted insurance evidence before an interrupted confirmation step.
- Critical independent transport gap identified: `services/api/src/modules/transport/transport.module.ts` allows transport request assignment by updating `MedicalTransportRequest.status` to `ASSIGNED` without an explicit payment/insurance clearance check. This is not the same model as appointment invoicing and MUST be designed/validated before autonomous paid transport dispatch is permitted. Do not claim the general medical financial fix covers transport.
- Pending operational lifecycle gap: unpaid REQUESTED appointment retains capacity until cancellation; expiration and released-slot lifecycle need explicit policy and regression coverage. Zero-priced appointments also need tested policy for immediate financial confirmation (there were zero active zero-price modalities in the current V4 fixture).
- Forgejo write-token not yet stored in Gateway under `forgejo-carepoint-write-token`; publication remains blocked by missing authorization. The branch is committed locally and recoverable through a Git bundle. No attempt to bypass protected branches.

## Forgejo full CI review, PR #38, 17 Oct 2026
- Label `ci-full` activated the opt-in suite (12 contexts). On commit `e0703bc2`, 11 contexts returned success (including one omitted CodeQL), and `CI / node` failed on the outdated static acceptance expectation in `services/api/scripts/v2-questionnaire-trigger-rules-smoke.mjs`.
- Root cause: the old contract demanded `safeDispatchAppointmentConfirmed` in the booking service, but that dispatch is intentionally moved to verified financial settlement. A pre-payment questionnaire would violate the new pending-appointment policy.
- Updated `ADM-076` smoke contract asserts `REQUESTED` at booking, absence of pre-payment dispatch, and presence of dispatch in BillingService following `confirmRequestedAppointmentIfCleared`.
- Tested `node scripts/v2-questionnaire-trigger-rules-smoke.mjs` and `node scripts/v2-questionnaire-engine-smoke.mjs` inside the isolated API build image: both passed, including ADM-076/ADM-077, DOC-084, PAT-107, PAT-095.
- The full CI must be re-run on the new pushed SHA before merging. Do not interpret old SHA CI as approving a new commit or a skipped SAST step as actual security coverage.

## Follow-up PR CI finding, 17 October
- PR #38 at commit `566022fb`: `CarePoint V4 Clone UAT Contracts` failed after 53s because `.ci/v4-smoke-inventory-contract.mjs` detected the updated `v2-questionnaire-trigger-rules-smoke.mjs` SHA no longer matched `ops/ci/V4_SMOKE_COVERAGE.json`.
- The modified ADM-076 acceptance had already passed in the compiled staging image. Updated only its SHA-256 entry from `984adaee...` to verified `2ce6d6bc...`, preserving `COMPILED_PASS` status and all 273 inventory records.
- `node .ci/v4-smoke-inventory-contract.mjs --self-test` PASS. The local `--run-compiled` sweep was not valid as a full pass without all built dependencies (21/113 in that host run); use CI's fully built environment for authoritative full-suite verification.
- No change to payment policy, database schema, any active V4 service, or V3.


## Booking/payment test harmonization — 17 October 2026
- On commit `61bef421`, CI Node progressed into API integration and failed in `release1-appointment-reminders-smoke.mjs`: expected immediate `CONFIRMED` but received the correct provisional `REQUESTED`.
- Updated this test to validate a prepayment `requested` notification, no false prepayment `confirmed` notification, a persisted mock payment receipt, and then the `CONFIRMED` event and reminder/reschedule/cancel lifecycle.
- Updated `slice3-smoke.mjs` to require unpaid join/consent denial, pay through the mock gateway, then request consent/readiness and exercise LiveKit.
- Updated `slice31-smoke.mjs` and `r6-adversarial-authorization-smoke.mjs` to settle verified invoices before accessing clinical record flows.
- Recorded SHA-256 for exactly four changed smoke scripts in `ops/ci/V4_SMOKE_COVERAGE.json`; all remain INTEGRATION_PENDING. `node --check` PASS for all four and `node .ci/v4-smoke-inventory-contract.mjs --self-test` PASS (273 classified).
- The four full HTTP integration scripts are not yet validated in a fresh CI run; do not claim an end-to-end pass until Forgejo reports it.
