# CarePoint V4 — Task 7 home/clinic start inventory and first gate

**Date:** 2026-10-23; concurrency checkpoint 2026-10-24 (Asia/Beirut). **State:** partial, isolated implementation; V4 feature not enabled or deployed.

## Actual entrypoints inspected

| Server path | Observed behavior | Change/status |
| --- | --- | --- |
| `POST /provider/workflows/home-visits/:appointmentId/arrive` | Assigned provider with HOME_VISIT arrival capability writes `HOME_VISIT_ARRIVED` event | V4-only server gate **inside transaction with appointment `FOR UPDATE` lock**, checks fresh assignment/status before event |
| `POST /provider/workflows/home-visits/:appointmentId/complete` | Assigned provider with completion capability and matching form writes `SERVICE_COMPLETION_CHECKLIST_CONFIRMED` event | Same V4-only transaction for first `CONFIRMED` completion; historical completed replays keep existing behavior |
| `POST /provider/workflows/medical-transport/:requestId/*` | Separate transport assignment/equipment workflow | Not changed; clinical acceptance must not subsume transport acceptance |
| Clinic check-in/start | No distinct `CLINIC_CHECKED_IN` endpoint found in inspected provider-workflow or scheduling module; referenced only as a historical event name in a decision-transaction guard | **BLOCKED:** requires a new authorized, versioned clinic-start contract and positive/negative UAT before activation |

## Authoritative home-visit rule

The shared `CareStartEligibilityService` now batches trusted `AppointmentVisitContext` rows. For `HOME_ARRIVAL`, besides appointment confirmation, recorded professional acceptance (when V4 feature enabled) and cleared finance, the decision requires:

- scheduled arrival within 60 minutes before `startsAt` through 60 minutes after `endsAt`;
- a saved HOME_VISIT context with validated address, confirmed patient contact and coordinates;
- the workflow's existing assigned-provider and category-capability check before the gate.

Stable denials include `HOME_WINDOW_NOT_OPEN`, `HOME_WINDOW_CLOSED`, `VISIT_CONTEXT_UNVERIFIED`, `PROFESSIONAL_ACCEPTANCE_PENDING` and the existing finance codes. A clinic row remains `MODALITY_GATE_NOT_CONNECTED` until its real endpoint and actor/visit-context checks have been implemented and tested.

## Test evidence

- Modified authoritative evaluator test was **RED** before adding the home context adapter, then **GREEN**.
- The new home-workflow test was **RED** before wiring its gate, then **GREEN**. It asserts a blocked arrival creates no workflow event, an authorized arrival creates one, a blocked first completion creates none, and V3 behavior remains untouched with the V4-only flag.
- A fresh aggregated run of **15 test files = 75 PASS, 0 FAIL** in the read-only, network-disabled API test container.
- **2026-10-24 concurrency regression:** appointment ownership is changed after the initial scoped read but before event persistence. The test failed **RED** with `Missing expected rejection` while the former provider could still write `HOME_VISIT_ARRIVED`; it became **GREEN** only after protecting the check and idempotent event write under a single PostgreSQL appointment row lock. The write revalidates current owner, patient, modality and `CONFIRMED` status, then reloads acceptance/finance/context while the row remains locked. This is a code-level test with a transaction double, not a real PostgreSQL race benchmark.

## Not yet certified

1. No full TypeScript build, real Nest DI startup, real JWT+PostgreSQL HTTP UAT or authenticated screenshot has been run for these new changes.
2. The stale-owner race has a RED→GREEN transaction regression, but a real two-connection PostgreSQL concurrency test (reassignment/cancellation competing against arrival/completion), service-level typecheck and audit-transaction recovery test are still required before certification.
3. Clinic has no newly validated start route; this task is **partial** and must not be marked complete. The separate transport UAT must run as part of release regression.
4. Nothing was deployed, no feature flag was enabled, and no V3, protected `main`, `Entorno-V4` or live database was changed.
