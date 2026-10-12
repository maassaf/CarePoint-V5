\set ON_ERROR_STOP on
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout='120s';
DO $$
DECLARE last_id text;last_hash text;head_id text;head_hash text;integrity_count integer;
BEGIN
 IF current_database()<>'carepoint_v4_regen_audit_20261012' THEN
   RAISE EXCEPTION 'SAFETY: never inspect a database other than the isolated audited V4 clone';
 END IF;
 IF (SELECT count(*) FROM "User")<>513 OR (SELECT count(*) FROM "PatientProfile")<>322
 OR (SELECT count(*) FROM "Provider")<>188 THEN
   RAISE EXCEPTION 'Protected user/profile baseline differs from pre-reset counts';
 END IF;
 IF (SELECT count(*) FROM "Appointment")<>2576 OR (SELECT count(*) FROM "Invoice")<>2576
 OR (SELECT count(*) FROM "ProviderWorkflowEvent" WHERE "eventType"='SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED')<>1562
 OR (SELECT count(*) FROM "AppointmentPrepTask")<>1073 THEN
   RAISE EXCEPTION 'Operational regeneration row totals mismatch';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "AppointmentLifecycleSignal" s
   LEFT JOIN "Appointment" a ON a.id=s."appointmentId"
   WHERE a.id IS NULL
 ) THEN
   RAISE EXCEPTION 'New appointment lifecycle signals point to missing appointments';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "AppointmentPrepTask" t
   LEFT JOIN "Appointment" a ON a.id=t."appointmentId"
   WHERE a.id IS NULL OR a.status<>'CONFIRMED'
    OR t."patientId"<>a."patientId" OR t."providerId"<>a."providerId"
    OR t.status<>'PENDING' OR t."completedAt" IS NOT NULL
    OR (t.code='DEVICE_CHECK' AND a.modality<>'TELEMEDICINE')
 ) THEN
   RAISE EXCEPTION 'Preparation task integrity violation';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "ProviderWorkflowEvent" e
   LEFT JOIN "Appointment" a ON a.id=e."contextId"
   WHERE e."eventType"='SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED'
    AND (a.id IS NULL OR a.status<>'COMPLETED' OR e."actorId" IS NOT NULL
     OR e.evidence->>'clinicalSignature'<>'false' OR e."patientId"<>a."patientId"
     OR e."providerId"<>a."providerId")
 ) THEN
   RAISE EXCEPTION 'Synthetic visit history not correctly marked and linked';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "Invoice" i
   LEFT JOIN "Appointment" a ON a.id=i."appointmentId"
   WHERE a.id IS NULL OR i."totalMinor"<>i."patientResponsibilityMinor"+i."insurerResponsibilityMinor"
      OR i."balanceDueMinor"<>i."patientResponsibilityMinor"-i."amountPaidMinor"
      OR (a.status='COMPLETED' AND i.status<>'PAID')
 ) THEN
   RAISE EXCEPTION 'Billing inconsistencies';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "AuditIntegrityRecord" r
   LEFT JOIN "AuditEvent" e ON e.id=r."auditEventId" WHERE e.id IS NULL
 ) OR EXISTS (
   SELECT 1 FROM (
     SELECT "previousHash",lag("eventHash") OVER(ORDER BY sequence) AS expected
     FROM "AuditIntegrityRecord"
   ) q WHERE q."previousHash" IS DISTINCT FROM q.expected
 ) THEN
   RAISE EXCEPTION 'Audit integrity chain broken; never drop/rewrite preserved audit events';
 END IF;
 SELECT count(*) INTO integrity_count FROM "AuditIntegrityRecord";
 SELECT "auditEventId","eventHash" INTO last_id,last_hash FROM "AuditIntegrityRecord" ORDER BY sequence DESC LIMIT 1;
 SELECT "lastAuditEventId","lastEventHash" INTO head_id,head_hash FROM "AuditIntegrityHead" WHERE id='default';
 IF integrity_count<>957 OR last_id IS DISTINCT FROM head_id OR last_hash IS DISTINCT FROM head_hash THEN
   RAISE EXCEPTION 'AuditIntegrityHead does not match last chain record';
 END IF;
END $$;
SELECT 'PASS' AS outcome,'active clone integrity' AS audit_scope,
 (SELECT count(*) FROM "User") AS users,
 (SELECT count(*) FROM "Appointment") AS appointments,
 (SELECT count(*) FROM "AppointmentPrepTask") AS pending_prep_tasks,
 (SELECT count(*) FROM "ProviderWorkflowEvent" WHERE "eventType"='SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED') AS synthetic_encounters,
 (SELECT count(*) FROM "AuditIntegrityRecord") AS intact_audit_events;
SELECT 'PRESERVED_LEGACY_AUDIT_REFERENCE' AS classification,"objectType",count(*) AS legacy_events
FROM "AuditEvent" a
WHERE ("objectType"='APPOINTMENT' AND "objectId" IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM "Appointment" b WHERE b.id=a."objectId"))
OR ("objectType"='MEDICAL_TRANSPORT_REQUEST' AND "objectId" IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM "MedicalTransportRequest" b WHERE b.id=a."objectId"))
GROUP BY "objectType" ORDER BY "objectType";
COMMIT;
