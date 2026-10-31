-- For disposable PostgreSQL only, after applying the professional-decision migration.
-- The fixture starts with a historical synthetic appointment in the pre-migration table.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "Appointment"
    WHERE "id" = 'synthetic-legacy-appointment'
      AND "professionalDecisionStatus" IS NULL
  ) THEN
    RAISE EXCEPTION 'Legacy appointments must retain NULL acceptance state';
  END IF;
END;
$$;

INSERT INTO "Appointment" ("id", "status", "professionalDecisionStatus")
VALUES ('synthetic-new-appointment', 'REQUESTED', 'PENDING');

INSERT INTO "AppointmentProfessionalDecisionEvent"
  ("id", "appointmentId", "providerId", "actorAccountId", "decision", "idempotencyKey")
VALUES
  ('synthetic-decision-1', 'synthetic-new-appointment', 'synthetic-provider',
   'synthetic-actor', 'DECLINED', 'synthetic-key-1');

INSERT INTO "ProfessionalDeclineCompensationJob"
  ("id", "decisionEventId", "sourceKind", "sourceRef", "amountMinor", "currency", "updatedAt")
VALUES
  ('synthetic-job-1', 'synthetic-decision-1', 'CARD_PAYMENT', 'card:synthetic-1', 15500, 'SAR', CURRENT_TIMESTAMP),
  ('synthetic-job-2', 'synthetic-decision-1', 'INSURANCE_AUTHORIZATION', 'insurance:synthetic-1', 15500, 'SAR', CURRENT_TIMESTAMP);

DO $$
BEGIN
  IF (SELECT count(*) FROM "ProfessionalDeclineCompensationJob"
      WHERE "decisionEventId" = 'synthetic-decision-1') <> 2 THEN
    RAISE EXCEPTION 'Card and insurance compensation must coexist';
  END IF;

  BEGIN
    INSERT INTO "AppointmentProfessionalDecisionEvent"
      ("id", "appointmentId", "providerId", "actorAccountId", "decision", "idempotencyKey")
    VALUES ('duplicate-event', 'synthetic-new-appointment', 'synthetic-provider',
            'synthetic-actor', 'ACCEPTED', 'synthetic-key-2');
    RAISE EXCEPTION 'Should reject second decision for same appointment';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO "AppointmentProfessionalDecisionEvent"
      ("id", "appointmentId", "providerId", "actorAccountId", "decision", "idempotencyKey")
    VALUES ('duplicate-key', 'synthetic-legacy-appointment', 'synthetic-provider',
            'synthetic-actor', 'ACCEPTED', 'synthetic-key-1');
    RAISE EXCEPTION 'Should reject repeated idempotency key';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    UPDATE "AppointmentProfessionalDecisionEvent"
      SET "reason" = 'changed' WHERE "id" = 'synthetic-decision-1';
    RAISE EXCEPTION 'Should reject mutation of immutable decision';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Professional decision events are immutable' THEN
      RAISE;
    END IF;
  END;

  BEGIN
    INSERT INTO "ProfessionalDeclineCompensationJob"
      ("id", "decisionEventId", "sourceKind", "sourceRef", "amountMinor", "currency", "updatedAt")
    VALUES ('duplicate-job', 'synthetic-decision-1', 'CARD_PAYMENT',
            'card:synthetic-1', 15500, 'SAR', CURRENT_TIMESTAMP);
    RAISE EXCEPTION 'Should reject duplicate compensation source';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO "ProfessionalDeclineCompensationJob"
      ("id", "decisionEventId", "sourceKind", "sourceRef", "amountMinor", "currency", "updatedAt")
    VALUES ('negative-job', 'synthetic-decision-1', 'CARD_PAYMENT',
            'card:synthetic-2', -1, 'SAR', CURRENT_TIMESTAMP);
    RAISE EXCEPTION 'Should reject negative compensation';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO "AppointmentProfessionalDecisionEvent"
      ("id", "appointmentId", "providerId", "actorAccountId", "decision", "idempotencyKey")
    VALUES ('invalid-decision', 'synthetic-legacy-appointment', 'synthetic-provider',
            'synthetic-actor', 'PENDING', 'synthetic-key-3');
    RAISE EXCEPTION 'Should reject PENDING as terminal event';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$$;

ROLLBACK;
