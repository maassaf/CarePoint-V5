# CarePoint V4 — Task 7 home/clinic start inventory and first gate

**Date:** 2026-10-23; home concurrency and clinic contract checkpoint 2026-10-24 (Asia/Beirut). **State:** code checkpoint completed; production certification pending; V4 feature not enabled or deployed.

## Actual entrypoints inspected

| Server path | Observed behavior | Change/status |
| --- | --- | --- |
| `POST /provider/workflows/home-visits/:appointmentId/arrive` | Assigned provider with HOME_VISIT arrival capability writes `HOME_VISIT_ARRIVED` event | V4-only server gate **inside transaction with appointment `FOR UPDATE` lock**, checks fresh assignment/status before event |
| `POST /provider/workflows/home-visits/:appointmentId/complete` | Assigned provider with completion capability and matching form writes `SERVICE_COMPLETION_CHECKLIST_CONFIRMED` event | Same V4-only transaction for first `CONFIRMED` completion; historical completed replays keep existing behavior |
| `POST /provider/workflows/medical-transport/:requestId/*` | Separate transport assignment/equipment workflow | Not changed; clinical acceptance must not subsume transport acceptance |
| `POST /provider/appointments/:appointmentId/clinic-start` | No distinct clinic-start endpoint existed at baseline | **New V4-only endpoint** with provider permission, explicit patient-presence attestation, assigned/active DOCTOR or OTHER_PROVIDER check, SERIALIZABLE appointment lock, fresh `CLINIC_START` eligibility, unique idempotency key, `CLINIC_STARTED` event and clinical audit in one transaction |

## Authoritative home-visit rule

The shared `CareStartEligibilityService` now batches trusted `AppointmentVisitContext` rows. For `HOME_ARRIVAL`, besides appointment confirmation, recorded professional acceptance (when V4 feature enabled) and cleared finance, the decision requires:

- scheduled arrival within 60 minutes before `startsAt` through 60 minutes after `endsAt`;
- a saved HOME_VISIT context with validated address, confirmed patient contact and coordinates;
- the workflow's existing assigned-provider and category-capability check before the gate.

Stable denials include `HOME_WINDOW_NOT_OPEN`, `HOME_WINDOW_CLOSED`, `VISIT_CONTEXT_UNVERIFIED`, `PROFESSIONAL_ACCEPTANCE_PENDING` and the existing finance codes. The new clinic route requires an explicit `attendanceConfirmed: true` from the assigned professional and checks `CLINIC_WINDOW_NOT_OPEN`, `CLINIC_WINDOW_CLOSED`, finance and acceptance before the first `CLINIC_STARTED` event. When the V4 feature is off, the clinic action still fails closed (`MODALITY_GATE_NOT_CONNECTED` in agenda and `CLINIC_START_NOT_ENABLED` at its new endpoint).

## Test evidence

- Modified authoritative evaluator test was **RED** before adding the home context adapter, then **GREEN**.
- The new home-workflow test was **RED** before wiring its gate, then **GREEN**. It asserts a blocked arrival creates no workflow event, an authorized arrival creates one, a blocked first completion creates none, and V3 behavior remains untouched with the V4-only flag.
- A fresh aggregated run of **15 test files = 75 PASS, 0 FAIL** in the read-only, network-disabled API test container.
- **2026-10-24 concurrency regression:** appointment ownership is changed after the initial scoped read but before event persistence. The test failed **RED** with `Missing expected rejection` while the former provider could still write `HOME_VISIT_ARRIVED`; it became **GREEN** only after protecting the check and idempotent event write under a single PostgreSQL appointment row lock. The write revalidates current owner, patient, modality and `CONFIRMED` status, then reloads acceptance/finance/context while the row remains locked. This is a code-level test with a transaction double, not a real PostgreSQL race benchmark.
- **2026-10-24 clinic RED→GREEN:** the evaluator initially returned `MODALITY_GATE_NOT_CONNECTED` and the clinic-start service was absent; the tests now prove an explicitly attested assigned doctor may start only when accepted and financially cleared. Foreign providers, absent attendance attestation, disabled V4 flag, duplicated or contradictory start keys are rejected. The existing authenticated Nest HTTP fixture was extended for the new route: missing JWT `401`, patient `403`, assigned doctor `200`. After updating its DI test fixture, a fresh read-only, no-network run of **16 test files / 76 PASS / 0 FAIL** was observed. These are integration doubles, **not** live authenticated UAT.

## Not yet certified

1. No full TypeScript build, real Nest DI startup, real JWT+PostgreSQL HTTP UAT or authenticated screenshot has been run for these new changes.
2. The stale-owner race has a RED→GREEN transaction regression, but a real two-connection PostgreSQL concurrency test (reassignment/cancellation competing against arrival/completion), service-level typecheck and audit-transaction recovery test are still required before certification.
3. The new clinic route is covered at the isolated HTTP and service-test levels, but the real Nest application startup, DB audit-chain persistence, two-connection clinic race tests, OTHER_PROVIDER clinic positive E2E, provider-side presence evidence and transport regression/UAT have **not** been certified. No clinical sign-in or start is allowed under the disabled V4 feature flag. Do **not** mark release-ready.
4. Nothing was deployed, no feature flag was enabled, and no V3, protected `main`, `Entorno-V4` or live database was changed.
