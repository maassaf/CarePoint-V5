\set ON_ERROR_STOP on
SET statement_timeout='180s';
SET client_min_messages=warning;
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'carepoint_v4_regen_audit_20261012' THEN
    RAISE EXCEPTION 'SAFETY: This validation SQL runs only against the isolated audit clone';
  END IF;
  IF (SELECT count(*) FROM "User") <> 513
    OR (SELECT count(*) FROM "PatientProfile") <> 322
    OR (SELECT count(*) FROM "Provider") <> 188
    OR (SELECT count(*) FROM "ProviderCredential") <> 166
    OR (SELECT count(*) FROM "AuthSession") <> 143
  THEN
    RAISE EXCEPTION 'SAFETY: unexpected identity or profile baseline';
  END IF;
END $$;
SELECT 'before', (SELECT count(*) FROM "User"),(SELECT count(*) FROM "Appointment"),(SELECT count(*) FROM "NotificationEvent"),(SELECT count(*) FROM "AnalyticsFact"),(SELECT count(*) FROM "TransportOperationalEscalation"),(SELECT count(*) FROM "AuditEvent");
TRUNCATE TABLE
 "Appointment", "MedicalTransportRequest", "EmergencyAmbulanceRequest",
 "AvailabilitySlot", "AvailabilityRule", "PatientAvailabilityRequest",
 "PatientWaitlistEntry", "AppointmentLifecycleSignal", "AppointmentReminderSchedule",
 "InsuranceClaim", "InsuranceRemittance", "TransportOperationalEscalation",
 "TransportTrackingSession", "TransportTripMilestone", "TransportUnitTelemetry",
 "NotificationEvent", "AnalyticsFact", "ProviderWorkflowEvent"
 RESTART IDENTITY CASCADE;
DO $$
BEGIN
  IF (SELECT count(*) FROM "User") <> 513
    OR (SELECT count(*) FROM "PatientProfile") <> 322
    OR (SELECT count(*) FROM "Provider") <> 188
    OR (SELECT count(*) FROM "ProviderCredential") <> 166
    OR (SELECT count(*) FROM "AuthSession") <> 143
  THEN RAISE EXCEPTION 'SAFETY: identity/profile preservation failed'; END IF;
  IF EXISTS(SELECT 1 FROM "ProviderWorkflowEvent") THEN RAISE EXCEPTION 'SAFETY: imported workflow rows remain'; END IF;
  IF EXISTS(SELECT 1 FROM "Appointment") OR EXISTS(SELECT 1 FROM "Invoice")
    OR EXISTS(SELECT 1 FROM "NotificationEvent") OR EXISTS(SELECT 1 FROM "AnalyticsFact")
    OR EXISTS(SELECT 1 FROM "MedicalTransportRequest")
  THEN RAISE EXCEPTION 'SAFETY: stale operational fixtures remain'; END IF;
END $$;
SELECT 'after', (SELECT count(*) FROM "User"),(SELECT count(*) FROM "Appointment"),(SELECT count(*) FROM "NotificationEvent"),(SELECT count(*) FROM "AnalyticsFact"),(SELECT count(*) FROM "TransportOperationalEscalation"),(SELECT count(*) FROM "AuditEvent");
COMMIT;
