# CarePoint V4 — clinic service-start review

Date: 2026-10-13. Scope: **feature branch only**, no active V4/V3 deployment.

## Implemented
- `POST /api/v1/clinical/appointments/:appointmentId/start` protected by `CLINICAL_RECORD_WRITE`.
- Feature gate `CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED` defaults OFF and start returns a conflict when OFF.
- Assigned active provider; `CLINIC` and `CONFIRMED` required.
- Serializable transaction reserves the audit-integrity chain before business reads, locks the appointment row, reloads status/provider, evaluates the shared financial authorization **inside that transaction**, and only then appends `CLINICAL_CARE_STARTED`.
- Repeated starts by the same clinician reuse the audited timestamp without appending again; a different clinician cannot reuse prior start evidence without reassignment review.
- Clinical records and finalization require actor-matched start evidence and refreshed financial clearance when the gate is ON.
- Transport, emergency dispatch and active deployments unchanged.
- Separate UAT-only Forgejo workflow gains a clinic source contract and concurrency cancellation for **future obsolete UAT runs**, without changing the pinned historical CI workflows.

## Local verification
- 62/62 repository contracts PASS (no external network access).
- 10/10 in-memory real `ClinicalService` mock scenarios PASS, including concurrent starts, idempotency, wrong provider, canceled visit, unpaid visit, emergency exclusion, feature OFF, and professional reassignment.
- Full backend TypeScript `tsc --noEmit`: exit 0.
- Historical Forgejo PR-policy integrity contract: PASS.

## Open release gates — do not mark as passed
1. No HTTP UAT against an API image rebuilt from this new commit.
2. No PostgreSQL concurrency/serialization load rehearsal for the new endpoint. In-memory serialization is not a substitute for database behavior.
3. No live/mock invoice reversal E2E after start and before subsequent clinical writes.
4. No web/mobile UI start/check-in workflow wiring.
5. No reviewed emergency financial-deferment workflow or scheduled transport invoice link.
6. Clone backup restore-and-compare rehearsal remains outstanding.
7. Do not enable `CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED` on active Entorno-V4.

The database and payment provider were not modified by these offline tests.
