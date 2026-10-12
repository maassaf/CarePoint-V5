# CarePoint V4 identity-preserving fixtures — isolated clone proof

This prototype is deliberately restricted to disposable database carepoint_v4_regen_audit_20261012. It must NOT be used on the live V4 database or on V3. It is not a general production reset command.

## Preserved identities
All users, login credentials, MFA, sessions, patient/provider/doctor profiles, provider credentials, catalog items, service definitions and existing synthetic insurance coverage are retained. No username or password is reset. Database trigger carepoint_appointment_pricing_snapshot automatically inserts exactly one pricing snapshot and invoice per appointment; this code intentionally never recreates them manually.

## Operational regeneration, demonstrated on clone
The reset script selectively clears 17 operational root tables; 79 tables are reached by their foreign-key closure, without reaching the protected identity tables. The generator then uses 322 existing patient profiles and 152 active schedulable providers to build 1,932 historical and 644 future appointments, 12,768 slots and 100 transport requests. The future appointments explicitly cover TELEMEDICINE, CLINIC and HOME_VISIT (confirmed: 107/108/107, requested: 107/107/108). Historical completed visits get mock receipts dated before the visit. Cancellations/no-shows result in VOID invoices. The audited clone had 1,713 mock receipts, 1,732 paid invoices and 19 currently approved eligible insurance cases. Future confirmed telemedicine cases cover paid-with-receipt, insured-approved and unpaid-denied. Insured cases reuse valid active policies and carry eligibility and prior authorization.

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
