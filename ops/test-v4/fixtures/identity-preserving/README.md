# CarePoint V4 identity-preserving fixtures — isolated clone proof

This prototype is deliberately restricted to disposable database carepoint_v4_regen_audit_20261012. It must NOT be used on the live V4 database or on V3. It is not a general production reset command.

## Preserved identities
All users, login credentials, MFA, sessions, patient/provider/doctor profiles, provider credentials, catalog items, service definitions and existing synthetic insurance coverage are retained. No username or password is reset. Database trigger carepoint_appointment_pricing_snapshot automatically inserts exactly one pricing snapshot and invoice per appointment; this code intentionally never recreates them manually.

## Operational regeneration, demonstrated on clone
The reset script selectively clears 18 operational root tables; 80 tables are reached by their foreign-key closure, without reaching the protected identity tables. The generator then uses 322 existing patient profiles and 152 active schedulable providers to build 1,932 historical and 644 future appointments, 12,768 slots, 100 transport requests, and 1,562 synthetic encounter-history events referring to actual completed fixture appointments. These events are specifically NOT clinician signatures and do not substitute for signed completion checklist evidence. The future appointments explicitly cover TELEMEDICINE, CLINIC and HOME_VISIT (confirmed: 107/108/107, requested: 107/107/108). Historical completed visits get mock receipts dated before the visit. Cancellations/no-shows result in VOID invoices. The audited clone had 1,713 mock receipts, 1,732 paid invoices and 60 approved eligible insurance cases spanning telemedicine (19), clinic (13), and home (28). Future confirmed telemedicine cases cover paid-with-receipt, insured-approved and unpaid-denied. Insured cases reuse valid active policies and carry eligibility and prior authorization.

Mock insurance and payment records are only fixtures, NOT evidence of a real payment provider executing transactions. All new transport requests remain REQUESTED; there is no assignment without clearance.

## How to verify safely
1. Restore the custom-format V4 test database backup into independent clone carepoint_v4_regen_audit_20261012.
2. Run reset-operational-clone-only.sql with psql -X -v ON_ERROR_STOP=1 against that clone.
3. Run generate-operational-fixtures-clone.sql with the same clone.
4. Check account ID fingerprints, historical receipt timestamps, slot capacity and booking overlap.
5. Export private, representative paid/insured/unpaid samples and pass their JSON Lines path to verify-financial-clearance-engine.mjs under Node 24.
6. Run clone-fixtures-safety.contract.test.mjs to assert clone restrictions and payment safety rules.

The scripts guard on the exact clone database name AND original user/profile counts; PostgreSQL transaction rollback makes failures non-partial. AuditEvent / AuditIntegrityRecord chains are preserved and require separate reconciliation. Additional operational tables not connected by foreign keys require further domain-level review.

Before a future controlled V4 rollout, implement a parameterized but strictly authorized workflow, ensure authenticated end-to-end patient/doctor/provider/insurance/transport UAT, take pre-apply backups and rehearse rollback. Do not infer emergency clinical exception permission from synthetic status. Do not modify V3.

## Synthetic encounter-history semantics
The 1,562 imported ProviderWorkflowEvent rows use event type SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED. Each carries actorId NULL, clinicalSignature false and an exact appointment relationship. This is not clinician-signed completion evidence, not authorization to access medical records and not an executed medical consultation. The 300 existing encrypted ClinicalRecord rows, 14,700 Observation rows and 901 Consent rows are retained as longitudinal records and are not falsely attached to new appointment IDs. Real signed notes, orders and prescriptions must be generated using authenticated clinical application services.

Approved insurance fixture cases cover all three modalities. No real insurer or payment gateway was contacted.

## Future patient-preparation tasks
The generator creates the same default task codes recognized by AppointmentContinuityService for future CONFIRMED appointments: PREPARE_QUESTIONS, REVIEW_DOCUMENTS, UPDATE_MEASUREMENTS, plus required DEVICE_CHECK only for TELEMEDICINE. All are PENDING with no fabricated completion actor, evidence, or clinical approval; REQUESTED appointments have no prep tasks until confirmed.

## Read-only integrity and legacy audit report
Run verify-isolated-clone.sql using psql -X -v ON_ERROR_STOP=1 against the clone after regeneration. It operates in a READ ONLY transaction, refuses any other database name and validates the pending preparation tasks, complete synthetic visit links, finance balances, automatic appointment signals and the pre-existing AuditIntegrityRecord hash sequence, head pointer and AuditEvent relationship.

The earlier synthetic dataset produced 72 audit entries for now-superseded medical transport requests and one for a superseded appointment. These are explicitly classified as PRESERVED_LEGACY_AUDIT_REFERENCE; they are not orphaned new entities or permission to rewrite immutable audit records. Before activating a replacement dataset, verify that operational screens do not dereference historic source identifiers as if those were live entities.
