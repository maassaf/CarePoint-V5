\set ON_ERROR_STOP on
SET statement_timeout = '240s';
SET client_min_messages = warning;
BEGIN;
SELECT pg_advisory_xact_lock(78642123);
DO $$
BEGIN
 IF current_database() <> 'carepoint_v4_regen_audit_20261012' THEN
  RAISE EXCEPTION 'REFUSE: operational seed works only on the audited disposable clone';
 END IF;
 IF (SELECT count(*) FROM "User") <> 513 OR (SELECT count(*) FROM "PatientProfile") <> 322
    OR (SELECT count(*) FROM "Provider") <> 188 THEN
  RAISE EXCEPTION 'REFUSE: identity baseline changed';
 END IF;
 IF EXISTS(SELECT 1 FROM "Appointment") OR EXISTS(SELECT 1 FROM "Invoice")
   OR EXISTS(SELECT 1 FROM "AvailabilitySlot") OR EXISTS(SELECT 1 FROM "PaymentReceipt") THEN
  RAISE EXCEPTION 'REFUSE: target not empty; reset audited clone first';
 END IF;
END $$;

CREATE TEMP TABLE _patients ON COMMIT DROP AS
 SELECT id, row_number() OVER(ORDER BY id)::integer AS rn, count(*) OVER()::integer AS total
 FROM "PatientProfile";

CREATE TEMP TABLE _services ON COMMIT DROP AS
 SELECT row_number() OVER(ORDER BY q."providerId")::integer AS sn, q.*
 FROM (
 SELECT DISTINCT ON (s."providerId")
   s."providerId",s.id AS "serviceId",m.modality,m."durationMinutes",m."priceMinor",s.currency,s.name
 FROM "Service" s
 JOIN "Provider" p ON p.id=s."providerId" AND p.status='ACTIVE'
 JOIN "ServiceModality" m ON m."serviceId"=s.id AND m.active=true
 WHERE s.active=true
 ORDER BY s."providerId",
  CASE
    WHEN (mod(abs(hashtext(s."providerId")::bigint),3)=0 AND m.modality='TELEMEDICINE')
      OR (mod(abs(hashtext(s."providerId")::bigint),3)=1 AND m.modality='CLINIC')
      OR (mod(abs(hashtext(s."providerId")::bigint),3)=2 AND m.modality='HOME_VISIT')
    THEN 0 ELSE 1 END,
  CASE WHEN m.modality='TELEMEDICINE' THEN 0 WHEN m.modality='CLINIC' THEN 1 ELSE 2 END,
  s.id
 )q;
DO $$
BEGIN
 IF (SELECT count(*) FROM _services)<100 THEN RAISE EXCEPTION 'Not enough active providers';END IF;
 IF (SELECT count(*) FROM _patients)<>322 THEN RAISE EXCEPTION 'Unexpected patient baseline';END IF;
END $$;

-- Rebuild schedules only; no existing Provider, Service, User, credential, or catalog modifications.
INSERT INTO "AvailabilityRule"
 ("id","providerId","serviceId","modality","timezone","weekday","startMinute","endMinute","intervalMinutes","slotCapacity","effectiveFrom","effectiveUntil","active","updatedAt")
SELECT gen_random_uuid()::text,s."providerId",s."serviceId",s.modality,
 'Asia/Beirut',wd,480,1020,180,1,CURRENT_DATE,CURRENT_DATE+29,true,NOW()
FROM _services s CROSS JOIN generate_series(0,6) wd;

INSERT INTO "AvailabilitySlot"
 ("id","providerId","serviceId","modality","startsAt","endsAt","capacity","bookedCount","status","sourceRuleId")
SELECT gen_random_uuid()::text,s."providerId",s."serviceId",s.modality,
 (CURRENT_DATE+offs+make_interval(hours=>hours)) AT TIME ZONE 'Asia/Beirut',
 (CURRENT_DATE+offs+make_interval(hours=>hours,mins=>s."durationMinutes")) AT TIME ZONE 'Asia/Beirut',
 1,0,'OPEN',r.id
FROM _services s CROSS JOIN generate_series(1,28) offs
CROSS JOIN (VALUES(8),(11),(14)) h(hours)
JOIN "AvailabilityRule" r ON r."providerId"=s."providerId" AND r."serviceId"=s."serviceId"
 AND r.modality=s.modality AND r.weekday=extract(dow FROM CURRENT_DATE+offs)::integer;

-- Patient history: dates from roughly 2 weeks to 9 months ago, rotating active providers.
INSERT INTO "Appointment"
 ("id","patientId","providerId","serviceId","idempotencyKey","modality","status","startsAt","endsAt","createdAt","updatedAt")
SELECT gen_random_uuid()::text,p.id,s."providerId",s."serviceId",
 'regen-hist-'||p.rn||'-'||v,s.modality,
 CASE WHEN (p.rn+v)%9=0 THEN 'NO_SHOW'
      WHEN (p.rn+v)%11=0 THEN 'CANCELLED' ELSE 'COMPLETED' END::"AppointmentStatus",
 (CURRENT_DATE - (17+v*58 + (p.rn%8)) + make_interval(hours=>(9 + (p.rn%3)*3))) AT TIME ZONE 'Asia/Beirut',
 (CURRENT_DATE - (17+v*58 + (p.rn%8)) + make_interval(hours=>(9 + (p.rn%3)*3),mins=>s."durationMinutes")) AT TIME ZONE 'Asia/Beirut',
 (CURRENT_DATE - (23+v*58 + (p.rn%8)))::timestamptz,NOW()
FROM _patients p CROSS JOIN generate_series(0,5) v
JOIN _services s ON s.sn=((p.rn - 1 + v*13)%(SELECT count(*) FROM _services))+1;

-- Select slots by half-month AND modality, not a global sorted slot index:
-- otherwise a fixed stride can accidentally select only one service modality.
CREATE TEMP TABLE _slot_selection ON COMMIT DROP AS
SELECT sl.id,sl."providerId",sl."serviceId",sl.modality,sl."startsAt",sl."endsAt",
 CASE WHEN ((sl."startsAt" AT TIME ZONE 'Asia/Beirut')::date-CURRENT_DATE)<=14 THEN 0 ELSE 1 END AS half,
 row_number() OVER(PARTITION BY
   CASE WHEN ((sl."startsAt" AT TIME ZONE 'Asia/Beirut')::date-CURRENT_DATE)<=14 THEN 0 ELSE 1 END,sl.modality
   ORDER BY sl."startsAt",sl."providerId",sl.id)::integer AS slotrank,
 count(*) OVER(PARTITION BY
   CASE WHEN ((sl."startsAt" AT TIME ZONE 'Asia/Beirut')::date-CURRENT_DATE)<=14 THEN 0 ELSE 1 END,sl.modality)::integer AS total_slots
FROM "AvailabilitySlot" sl;

CREATE TEMP TABLE _future_assignments ON COMMIT DROP AS
SELECT p.id AS patient_id,p.rn,h.half,
 CASE mod(p.rn+h.half,3) WHEN 0 THEN 'TELEMEDICINE'
    WHEN 1 THEN 'CLINIC' ELSE 'HOME_VISIT' END::"AppointmentModality" AS target_modality,
 row_number() OVER(PARTITION BY h.half,mod(p.rn+h.half,3) ORDER BY p.rn)::integer AS pick_index,
 count(*) OVER(PARTITION BY h.half,mod(p.rn+h.half,3))::integer AS pick_count
FROM _patients p CROSS JOIN (VALUES(0),(1)) AS h(half);

DO $$
BEGIN
 IF EXISTS(
   SELECT 1 FROM _future_assignments f
   LEFT JOIN (SELECT half,modality,max(total_slots) AS available FROM _slot_selection GROUP BY half,modality) sl
   ON sl.half=f.half AND sl.modality=f.target_modality
   WHERE sl.available IS NULL OR sl.available<f.pick_count*3
 ) THEN
   RAISE EXCEPTION 'Insufficient independent future slots per requested modality';
 END IF;
END $$;

-- One future CONFIRMED visit plus a later REQUESTED visit per patient,
-- alternating the modality so clinic, telehealth and home visits are all tested.
INSERT INTO "Appointment"
 ("id","patientId","providerId","serviceId","slotId","idempotencyKey","modality","status","startsAt","endsAt","updatedAt")
SELECT gen_random_uuid()::text,f.patient_id,sl."providerId",sl."serviceId",sl.id,
 'regen-future-'||f.rn||'-'||sl.half,sl.modality,
 CASE WHEN sl.half=0 THEN 'CONFIRMED' ELSE 'REQUESTED' END::"AppointmentStatus",
 sl."startsAt",sl."endsAt",NOW()
FROM _future_assignments f JOIN _slot_selection sl
  ON sl.half=f.half AND sl.modality=f.target_modality
 AND sl.slotrank=1+((f.pick_index-1)*(sl.total_slots/f.pick_count));

UPDATE "AvailabilitySlot" sl
SET "bookedCount"=x.ct
FROM (SELECT "slotId",count(*)::integer ct FROM "Appointment" WHERE "slotId" IS NOT NULL GROUP BY "slotId") x
WHERE sl.id=x."slotId";

-- PricingSnapshot and Invoice are created atomically by the active
-- carepoint_appointment_pricing_snapshot AFTER INSERT trigger. Never duplicate.
DO $$
BEGIN
 IF (SELECT count(*) FROM "Invoice") <> (SELECT count(*) FROM "Appointment") OR
    (SELECT count(*) FROM "PricingSnapshot") <> (SELECT count(*) FROM "Appointment") THEN
    RAISE EXCEPTION 'Existing pricing trigger did not create one invoice/snapshot per appointment';
 END IF;
END $$;

-- Use ONLY existing valid synthetic insurance policies, retained with patient profiles.
CREATE TEMP TABLE _insured ON COMMIT DROP AS
SELECT DISTINCT ON (i.id) i.id AS invoice_id, i."appointmentId" AS appointment_id,
 i."patientId" AS patient_id, i."providerId" AS provider_id,
 i."totalMinor" AS insured_amount,c.id AS coverage_id
FROM "Invoice" i JOIN "Appointment" a ON a.id=i."appointmentId"
JOIN "InsuranceCoverage" c ON c."patientId"=i."patientId" AND c.status='ACTIVE'
 AND (c."effectiveFrom" IS NULL OR c."effectiveFrom"<=CURRENT_DATE)
 AND (c."effectiveUntil" IS NULL OR c."effectiveUntil">=CURRENT_DATE)
WHERE a.status='CONFIRMED'
ORDER BY i.id,c.id;

UPDATE "Invoice" i SET "insurerResponsibilityMinor"=i."totalMinor",
 "patientResponsibilityMinor"=0,"balanceDueMinor"=0,status='PAID'
FROM _insured x WHERE i.id=x.invoice_id;

INSERT INTO "InsuranceEligibilityCheck"
 ("id","appointmentId","coverageId","patientId","providerId","idempotencyKey","gateway","status",
 "estimatedPatientMinor","estimatedInsurerMinor","expiresAt")
SELECT gen_random_uuid()::text,appointment_id,coverage_id,patient_id,provider_id,
 'regen-eligible-'||invoice_id,'MOCK','ELIGIBLE',0,insured_amount,NOW()+interval '60 days'
FROM _insured;

INSERT INTO "PriorAuthorization"
 ("id","appointmentId","coverageId","patientId","providerId","idempotencyKey","gateway","status",
 "approvedAmountMinor","validUntil")
SELECT gen_random_uuid()::text,appointment_id,coverage_id,patient_id,provider_id,
 'regen-auth-'||invoice_id,'MOCK','APPROVED',insured_amount,NOW()+interval '60 days'
FROM _insured;

-- Completed historical visits must have been paid before their service start.
-- Unperformed historical cancellations/no-shows are VOID, never falsely PAID.
UPDATE "Invoice" i SET status='VOID',"voidedAt"=a."startsAt",
 "balanceDueMinor"=i."totalMinor"
FROM "Appointment" a WHERE a.id=i."appointmentId"
 AND a.status IN ('CANCELLED','NO_SHOW');

UPDATE "Invoice" i SET "issuedAt"=a."createdAt"
FROM "Appointment" a WHERE a.id=i."appointmentId"
 AND a.status IN ('COMPLETED','NO_SHOW','CANCELLED');

UPDATE "PricingSnapshot" p SET "createdAt"=a."createdAt"
FROM "Appointment" a WHERE a.id=p."appointmentId"
 AND a.status IN ('COMPLETED','NO_SHOW','CANCELLED');

CREATE TEMP TABLE _paid ON COMMIT DROP AS
SELECT id FROM (
 SELECT i.id,a.status,row_number() OVER(PARTITION BY a.status ORDER BY i.id) AS rn
 FROM "Invoice" i JOIN "Appointment" a ON a.id=i."appointmentId"
 LEFT JOIN _insured x ON x.invoice_id=i.id
 WHERE a.status='COMPLETED'
   OR (a.status='CONFIRMED' AND x.invoice_id IS NULL)
)q WHERE status='COMPLETED' OR rn%2=0;

UPDATE "Invoice" i SET "amountPaidMinor"=i."totalMinor", "balanceDueMinor"=0,status='PAID'
FROM _paid x WHERE x.id=i.id;

INSERT INTO "PaymentIntent"
 ("id","invoiceId","patientId","providerId","amountMinor","currency","gateway","gatewayIntentRef","idempotencyKey","status","succeededAt","createdAt","updatedAt")
SELECT gen_random_uuid()::text,i.id,i."patientId",i."providerId",i."totalMinor",i.currency,
 'MOCK','regen-psp-'||substr(md5(i.id),1,24),'regen-intent-'||i.id,'SUCCEEDED',
 CASE WHEN a.status='COMPLETED' THEN a."startsAt"-interval '1 day' ELSE NOW() END,
 CASE WHEN a.status='COMPLETED' THEN a."startsAt"-interval '2 days' ELSE NOW() END,
 NOW()
FROM "Invoice" i JOIN _paid p ON p.id=i.id JOIN "Appointment" a ON a.id=i."appointmentId";

INSERT INTO "PaymentReceipt"
 ("id","number","invoiceId","paymentIntentId","patientId","providerId","amountMinor","currency","issuedAt")
SELECT gen_random_uuid()::text,'RCT-REGEN-'||substr(md5(t.id),1,24),t."invoiceId",t.id,
 t."patientId",t."providerId",t."amountMinor",t.currency,t."succeededAt"
FROM "PaymentIntent" t;

-- Create the same default preparation tasks as AppointmentContinuityService.
-- Only CONFIRMED visits receive them; REQUESTED visits are not scheduled care.
-- Leave all patient tasks PENDING, with no fabricated evidence or actor completion.
INSERT INTO "AppointmentPrepTask"
 ("id","appointmentId","patientId","providerId","code","taskType",
  "required","status","dueAt","updatedAt")
SELECT gen_random_uuid()::text,a.id,a."patientId",a."providerId",
 task.code,task.task_type,task.required,'PENDING',a."startsAt",NOW()
FROM "Appointment" a CROSS JOIN LATERAL (
 VALUES ('PREPARE_QUESTIONS','QUESTIONS',false),
        ('REVIEW_DOCUMENTS','DOCUMENT',false),
        ('UPDATE_MEASUREMENTS','OBSERVATION',false),
        ('DEVICE_CHECK','DEVICE_CHECK',true)
) AS task(code,task_type,required)
WHERE a.status='CONFIRMED'
  AND (task.code<>'DEVICE_CHECK' OR a.modality='TELEMEDICINE');

-- Imported episode markers are synthetic UAT fixtures, NOT evidence of
-- signed provider completion, clinician consent or a finalized care plan.
-- Never use the protected SERVICE_COMPLETION_CHECKLIST_CONFIRMED event name
-- because the authenticated API requires a matching signed form response.
INSERT INTO "ProviderWorkflowEvent"
 ("id","providerId","patientId","contextType","contextId","eventType",
  "evidence","idempotencyKey","actorId","occurredAt")
SELECT gen_random_uuid()::text,a."providerId",a."patientId",'APPOINTMENT',a.id,
 'SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED',
 jsonb_build_object('synthetic',true,'source','V4_IDENTITY_PRESERVING_FIXTURES',
                    'clinicalSignature',false,'appointmentStatus','COMPLETED',
                    'modality',a.modality::text),
 'regen-history-visit-'||a.id,NULL,a."endsAt"
FROM "Appointment" a WHERE a.status='COMPLETED';

-- Rebuild a small balanced sample of mock planned transport requests.
INSERT INTO "MedicalTransportRequest"
 ("id","patientId","mode","status","assistance","scheduledFor","pickupAddress","destinationAddress","clientRequestId","updatedAt")
SELECT gen_random_uuid()::text,p.id,
 CASE WHEN p.rn%8=0 THEN 'AIR' ELSE 'GROUND' END::"MedicalTransportMode",
 'REQUESTED'::"MedicalTransportStatus",
 CASE WHEN p.rn%4=0 THEN 'WHEELCHAIR' ELSE 'STANDARD' END::"MedicalTransportAssistance",
 NOW()+make_interval(days=>1+(p.rn%20),hours=>8+(p.rn%5)),
 'Synthetic pickup zone '||p.rn,'Synthetic destination care center '||(p.rn%7),
 'regen-transport-'||p.rn,NOW()
FROM _patients p WHERE p.rn<=100;

DO $$
DECLARE n_patients integer; n_futures integer; n_history integer;
BEGIN
 SELECT count(*) INTO n_patients FROM _patients;
 SELECT count(*) INTO n_futures FROM "Appointment" WHERE status IN ('CONFIRMED','REQUESTED');
 SELECT count(*) INTO n_history FROM "Appointment" WHERE status IN ('COMPLETED','NO_SHOW','CANCELLED');
 IF n_futures<>n_patients*2 OR n_history<>n_patients*6 THEN
  RAISE EXCEPTION 'Expected 2 future and 6 historical appointments per patient, got % %',n_futures,n_history;
 END IF;
 IF (SELECT count(*) FROM "Invoice") <> (SELECT count(*) FROM "Appointment") THEN
   RAISE EXCEPTION 'Every appointment must have invoice';
 END IF;
 IF (SELECT count(*) FROM "PaymentReceipt") <> (SELECT count(*) FROM _paid) THEN
   RAISE EXCEPTION 'Paid transactions missing receipts';
 END IF;
 IF EXISTS (
 SELECT 1 FROM "Appointment" a JOIN "Invoice" i ON i."appointmentId"=a.id
 WHERE (a.status='COMPLETED' AND i.status<>'PAID')
    OR (a.status IN ('CANCELLED','NO_SHOW') AND i.status<>'VOID')
 ) THEN
  RAISE EXCEPTION 'Historical visit/payment mismatch';
 END IF;
 IF EXISTS (
 SELECT 1 FROM "Appointment" a JOIN "Invoice" i ON i."appointmentId"=a.id
 JOIN "PaymentReceipt" r ON r."invoiceId"=i.id
 WHERE a.status='COMPLETED' AND r."issuedAt">=a."startsAt"
 ) THEN
  RAISE EXCEPTION 'Historical visit was paid too late';
 END IF;
 IF EXISTS (SELECT 1 FROM "MedicalTransportRequest" WHERE status<>'REQUESTED' OR "assignedProviderId" IS NOT NULL) THEN
  RAISE EXCEPTION 'Transport assigned before service and financial gate';
 END IF;
 IF (SELECT count(*) FROM _insured)<10 OR (SELECT count(*) FROM _paid)<10 THEN
   RAISE EXCEPTION 'Insufficient approved insurance/payment fixture coverage';
 END IF;
 IF (SELECT count(DISTINCT modality) FROM "Appointment" WHERE status='CONFIRMED') <> 3 THEN
   RAISE EXCEPTION 'Fixture modalities must cover telemedicine, clinic, and home visits';
 END IF;
 IF (SELECT count(DISTINCT a.modality) FROM "Invoice" i
     JOIN "Appointment" a ON a.id=i."appointmentId"
     WHERE i."insurerResponsibilityMinor">0 AND a.status='CONFIRMED') <> 3 THEN
   RAISE EXCEPTION 'Synthetic approved insurance must cover all three visit modalities';
 END IF;
 IF EXISTS (
 SELECT 1 FROM "Appointment" a JOIN "Appointment" b
 ON a.id < b.id AND a."startsAt"<b."endsAt" AND b."startsAt"<a."endsAt"
 AND (a."patientId"=b."patientId" OR a."providerId"=b."providerId")
 WHERE a.status NOT IN ('NO_SHOW','CANCELLED') AND b.status NOT IN ('NO_SHOW','CANCELLED')
 ) THEN
  RAISE EXCEPTION 'Overlapping patient/provider appointments discovered';
 END IF;
 IF (SELECT count(*) FROM "AppointmentPrepTask")
     <> 3*(SELECT count(*) FROM "Appointment" WHERE status='CONFIRMED')
        + (SELECT count(*) FROM "Appointment"
           WHERE status='CONFIRMED' AND modality='TELEMEDICINE') THEN
   RAISE EXCEPTION 'Preparation tasks must match confirmed visit modality and defaults';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "AppointmentPrepTask" p
   LEFT JOIN "Appointment" a ON a.id=p."appointmentId"
   WHERE a.id IS NULL OR a.status<>'CONFIRMED'
     OR p."patientId"<>a."patientId" OR p."providerId"<>a."providerId"
     OR p.status<>'PENDING' OR p."completedByActorId" IS NOT NULL
     OR p."completedAt" IS NOT NULL
     OR (p.code='DEVICE_CHECK' AND a.modality<>'TELEMEDICINE')
 ) THEN
   RAISE EXCEPTION 'Pending preparation tasks are inconsistent with active visits';
 END IF;
 IF (SELECT count(*) FROM "ProviderWorkflowEvent"
     WHERE "eventType"='SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED')
       <> (SELECT count(*) FROM "Appointment" WHERE status='COMPLETED') THEN
   RAISE EXCEPTION 'Synthetic encounter evidence must match every completed appointment';
 END IF;
 IF EXISTS (
   SELECT 1 FROM "ProviderWorkflowEvent" e
   LEFT JOIN "Appointment" a ON a.id=e."contextId"
   WHERE e."eventType"='SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED'
     AND (a.id IS NULL OR a."patientId"<>e."patientId"
       OR a."providerId"<>e."providerId" OR a.status<>'COMPLETED'
       OR e."actorId" IS NOT NULL OR
       e.evidence->>'clinicalSignature'<>'false')
 ) THEN
   RAISE EXCEPTION 'Synthetic encounter history not aligned with its appointment';
 END IF;
  IF (SELECT count(*) FROM "User")<>513 OR (SELECT count(*) FROM "Provider")<>188 THEN
  RAISE EXCEPTION 'Identity mutation detected';
 END IF;
END $$;
SELECT 'completed_on_clone_only', (SELECT count(*) FROM "Appointment"),
 (SELECT count(*) FROM "Invoice"),(SELECT count(*) FROM "PaymentReceipt"),
 (SELECT count(*) FROM _insured),(SELECT count(*) FROM "AvailabilitySlot"),
 (SELECT count(*) FROM "MedicalTransportRequest");
COMMIT;
