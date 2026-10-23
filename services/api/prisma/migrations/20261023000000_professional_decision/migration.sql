-- Additive V4-only professional acceptance state. Existing appointments stay NULL.
CREATE TYPE "ProfessionalDecisionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED');
CREATE TYPE "ProfessionalCompensationSourceKind" AS ENUM ('CARD_PAYMENT', 'INSURANCE_AUTHORIZATION', 'UNMATCHED_FINANCIAL_EXPOSURE');
CREATE TYPE "ProfessionalCompensationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED');

ALTER TABLE "Appointment" ADD COLUMN "professionalDecisionStatus" "ProfessionalDecisionStatus";

CREATE TABLE "AppointmentProfessionalDecisionEvent" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "actorAccountId" TEXT NOT NULL,
    "decision" "ProfessionalDecisionStatus" NOT NULL,
    "reason" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppointmentProfessionalDecisionEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppointmentProfessionalDecisionEvent_decision_check"
        CHECK ("decision" IN ('ACCEPTED', 'DECLINED'))
);

CREATE UNIQUE INDEX "AppointmentProfessionalDecisionEvent_appointmentId_key"
    ON "AppointmentProfessionalDecisionEvent"("appointmentId");
CREATE UNIQUE INDEX "AppointmentProfessionalDecisionEvent_idempotencyKey_key"
    ON "AppointmentProfessionalDecisionEvent"("idempotencyKey");
CREATE INDEX "AppointmentProfessionalDecisionEvent_providerId_decidedAt_idx"
    ON "AppointmentProfessionalDecisionEvent"("providerId", "decidedAt");

CREATE TABLE "ProfessionalDeclineCompensationJob" (
    "id" TEXT NOT NULL,
    "decisionEventId" TEXT NOT NULL,
    "sourceKind" "ProfessionalCompensationSourceKind" NOT NULL,
    "sourceRef" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "ProfessionalCompensationStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "externalRef" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProfessionalDeclineCompensationJob_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProfessionalDeclineCompensationJob_amount_check" CHECK ("amountMinor" >= 0),
    CONSTRAINT "ProfessionalDeclineCompensationJob_attempts_check" CHECK ("attemptCount" >= 0)
);

CREATE UNIQUE INDEX "profacc_comp_source_unique"
    ON "ProfessionalDeclineCompensationJob"("decisionEventId", "sourceKind", "sourceRef");
CREATE INDEX "ProfessionalDeclineCompensationJob_status_nextAttemptAt_idx"
    ON "ProfessionalDeclineCompensationJob"("status", "nextAttemptAt");

ALTER TABLE "AppointmentProfessionalDecisionEvent"
    ADD CONSTRAINT "AppointmentProfessionalDecisionEvent_appointmentId_fkey"
    FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProfessionalDeclineCompensationJob"
    ADD CONSTRAINT "ProfessionalDeclineCompensationJob_decisionEventId_fkey"
    FOREIGN KEY ("decisionEventId") REFERENCES "AppointmentProfessionalDecisionEvent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Immutable clinical decision audit: application retries read the existing row.
CREATE FUNCTION "reject_professional_decision_mutation"()
RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Professional decision events are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AppointmentProfessionalDecisionEvent_immutable"
    BEFORE UPDATE OR DELETE ON "AppointmentProfessionalDecisionEvent"
    FOR EACH ROW EXECUTE FUNCTION "reject_professional_decision_mutation"();
