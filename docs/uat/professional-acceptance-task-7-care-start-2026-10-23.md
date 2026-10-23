# CarePoint V4 — Task 7 home/clinic start inventory and first gate

**Date:** 2026-10-23 (Asia/Beirut). **State:** partial, isolated implementation; V4 feature not enabled or deployed.

## Actual entrypoints inspected

| Server path | Observed behavior | Change/status |
| --- | --- | --- |
| `POST /provider/workflows/home-visits/:appointmentId/arrive` | Assigned provider with HOME_VISIT arrival capability writes `HOME_VISIT_ARRIVED` event | New server-side gate before creating clinical event, behind V4-only flag |
| `POST /provider/workflows/home-visits/:appointmentId/complete` | Assigned provider with completion capability and matching form writes `SERVICE_COMPLETION_CHECKLIST_CONFIRMED` event | New gate for first `CONFIRMED` completion, preserving historical completed retries |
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

## Not yet certified

1. No full TypeScript build, real Nest DI startup, real JWT+PostgreSQL HTTP UAT or authenticated screenshot has been run for these new changes.
2. The assignment remains checked in the workflow before gating, but a concurrent reassignment between that read and `recordOnce` still needs a transactional ownership/race regression before calling the home route fully hardened.
3. Clinic has no newly validated start route; this task is **partial** and must not be marked complete. The separate transport UAT must run as part of release regression.
4. Nothing was deployed, no feature flag was enabled, and no V3, protected `main`, `Entorno-V4` or live database was changed.
