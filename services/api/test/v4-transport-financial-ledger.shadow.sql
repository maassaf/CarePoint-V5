-- Run in transaction with migration.sql; ROLLBACK after assertions.
-- Shadow UAT only. No transport request, patient, or ledger data persist.
INSERT INTO "MedicalTransportRequest" ("id","patientId","mode","scheduledFor","clientRequestId","updatedAt")
SELECT 'transport-ledger-uat-1', p.id, 'GROUND'::"MedicalTransportMode",
       now()+interval '1 day', 'transport-ledger-uat-1', now()
FROM "PatientProfile" p LIMIT 1;

DO $test$
DECLARE id_patient TEXT;
BEGIN
 SELECT "patientId" INTO id_patient FROM "MedicalTransportRequest" WHERE id='transport-ledger-uat-1';
 IF id_patient IS NULL THEN RAISE EXCEPTION 'No patient or transport request to test'; END IF;

 INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
 VALUES ('transport-quote-uat-1','transport-ledger-uat-1',id_patient,'GROUND',1,'SAR',15500,3000,12500,now()+interval '1 day');

 INSERT INTO "TransportFinancialInvoice" (
   "id","number","quoteId","patientId","currency","totalMinor",
   "patientResponsibilityMinor","insurerResponsibilityMinor",
   "amountPaidMinor","amountRefundedMinor","balanceDueMinor","status","updatedAt"
 ) VALUES (
   'transport-invoice-uat-1','T-UAT-001','transport-quote-uat-1',id_patient,'SAR',15500,
   3000,12500,3000,0,0,'PAID',now()
 );

 BEGIN
  INSERT INTO "TransportFinancialInvoice" (
    "id","number","quoteId","patientId","currency","totalMinor",
    "patientResponsibilityMinor","insurerResponsibilityMinor",
    "amountPaidMinor","amountRefundedMinor","balanceDueMinor","status","updatedAt"
  ) VALUES (
    'transport-invoice-bad','T-UAT-002','transport-quote-uat-1',id_patient,'SAR',15500,
    3000,12500,5000,0,-2000,'PAID',now()
  );
  RAISE EXCEPTION 'Invalid accounting invoice accepted';
 EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS: invoice rejects overpayment/negative balance'; END;

 BEGIN
  INSERT INTO "TransportFinancialInvoice" (
    "id","number","quoteId","patientId","currency","totalMinor",
    "patientResponsibilityMinor","insurerResponsibilityMinor",
    "amountPaidMinor","amountRefundedMinor","balanceDueMinor","status","updatedAt"
  ) VALUES (
    'transport-invoice-replay','T-UAT-003','transport-quote-uat-1',id_patient,'SAR',15500,
    3000,12500,3000,0,0,'PAID',now()
  );
  RAISE EXCEPTION 'Duplicate invoice for quote accepted';
 EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS: one invoice per transport quote'; END;

 INSERT INTO "TransportFinancialCapture" ("id","quoteId","patientId","gateway","externalIntentRef","externalReceiptRef","currency","amountMinor","verifiedAt")
 VALUES ('transport-capture-uat-1','transport-quote-uat-1',id_patient,'SHADOW_TEST','shadow-intent-1','shadow-receipt-1','SAR',3000,now());

 INSERT INTO "TransportFinancialRefund" ("id","captureId","gateway","externalRefundRef","currency","amountMinor","verifiedAt")
 VALUES ('transport-refund-uat-1','transport-capture-uat-1','SHADOW_TEST','shadow-refund-1','SAR',1000,now());

 INSERT INTO "TransportFinancialInsuranceAuthorization" ("id","quoteId","patientId","insurer","externalAuthorizationRef","status","approvedAmountMinor","validUntil","verifiedAt")
 VALUES ('transport-insurance-uat-1','transport-quote-uat-1',id_patient,'SHADOW_INSURER','shadow-authorization-1','APPROVED',12500,now()+interval '1 day',now());

 IF (SELECT count(*) FROM "TransportFinancialQuote" WHERE id='transport-quote-uat-1') != 1
    THEN RAISE EXCEPTION 'Quote insertion failed'; END IF;

 BEGIN
  INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
  VALUES ('transport-quote-invalid','transport-ledger-uat-1',id_patient,'GROUND',2,'SAR',15500,10,12500,now()+interval '1 day');
  RAISE EXCEPTION 'Invalid allocation accepted';
 EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS: check constraint blocks invalid allocation'; END;

 BEGIN
  INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
  VALUES ('transport-quote-duplicate','transport-ledger-uat-1',id_patient,'GROUND',1,'SAR',15500,3000,12500,now()+interval '1 day');
  RAISE EXCEPTION 'Duplicate quote version accepted';
 EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS: duplicate quote version blocked'; END;

 BEGIN
  INSERT INTO "TransportFinancialCapture" ("id","quoteId","patientId","gateway","externalIntentRef","externalReceiptRef","currency","amountMinor","verifiedAt")
  VALUES ('transport-capture-duplicate','transport-quote-uat-1',id_patient,'SHADOW_TEST','shadow-intent-1','shadow-receipt-2','SAR',3000,now());
  RAISE EXCEPTION 'Duplicate external intent accepted';
 EXCEPTION WHEN unique_violation THEN RAISE NOTICE 'PASS: idempotency unique constraint blocked replay'; END;

 BEGIN
  INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
  VALUES ('transport-quote-missing-request','nonexistent-transport',id_patient,'GROUND',1,'SAR',100,100,0,now()+interval '1 day');
  RAISE EXCEPTION 'Missing request reference accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: orphan transport quote blocked'; END;

 BEGIN
  INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
  VALUES ('transport-quote-wrong-patient','transport-ledger-uat-1','wrong-patient-id','GROUND',3,'SAR',15500,3000,12500,now()+interval '1 day');
  RAISE EXCEPTION 'Wrong patient for transport request accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: quote patient ID must match request'; END;

 BEGIN
  INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
  VALUES ('transport-quote-wrong-mode','transport-ledger-uat-1',id_patient,'AIR',3,'SAR',15500,3000,12500,now()+interval '1 day');
  RAISE EXCEPTION 'Wrong transport mode accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: quote transport mode must match request'; END;

 INSERT INTO "TransportFinancialQuote" ("id","transportRequestId","patientId","mode","quoteVersion","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","validUntil")
 VALUES ('transport-quote-uat-2','transport-ledger-uat-1',id_patient,'GROUND',2,'SAR',15500,3000,12500,now()+interval '1 day');

 BEGIN
  INSERT INTO "TransportFinancialInvoice" ("id","number","quoteId","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","amountPaidMinor","amountRefundedMinor","balanceDueMinor","status","updatedAt")
  VALUES ('transport-invoice-wrong-currency','T-UAT-004','transport-quote-uat-2',id_patient,'USD',15500,3000,12500,3000,0,0,'PAID',now());
  RAISE EXCEPTION 'Invoice mismatch currency accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: invoice currency must match quote'; END;
 BEGIN
  INSERT INTO "TransportFinancialInvoice" ("id","number","quoteId","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor","amountPaidMinor","amountRefundedMinor","balanceDueMinor","status","updatedAt")
  VALUES ('transport-invoice-wrong-total','T-UAT-005','transport-quote-uat-2',id_patient,'SAR',15000,2500,12500,0,0,2500,'OPEN',now());
  RAISE EXCEPTION 'Invoice amount different from quote accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: invoice totals and payer shares must match quote'; END;


 BEGIN
  INSERT INTO "TransportFinancialCapture" ("id","quoteId","patientId","gateway","externalIntentRef","externalReceiptRef","currency","amountMinor","verifiedAt")
  VALUES ('transport-capture-wrong-patient','transport-quote-uat-1','wrong-patient-id','SHADOW_TEST','shadow-intent-wrong','shadow-receipt-wrong','SAR',3000,now());
  RAISE EXCEPTION 'PSP receipt mismatch patient accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: capture patient must match quote'; END;

 BEGIN
  INSERT INTO "TransportFinancialRefund" ("id","captureId","gateway","externalRefundRef","currency","amountMinor","verifiedAt")
  VALUES ('transport-refund-wrong-currency','transport-capture-uat-1','SHADOW_TEST','shadow-refund-wrong','USD',1000,now());
  RAISE EXCEPTION 'Refund wrong currency accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: refund currency must match capture'; END;

 BEGIN
  INSERT INTO "TransportFinancialInsuranceAuthorization" ("id","quoteId","patientId","insurer","externalAuthorizationRef","status","approvedAmountMinor","validUntil","verifiedAt")
  VALUES ('transport-insurance-wrong-patient','transport-quote-uat-1','wrong-patient-id','SHADOW_INSURER','shadow-auth-wrong','APPROVED',12500,now()+interval '1 day',now());
  RAISE EXCEPTION 'Insurer authorization wrong patient accepted';
 EXCEPTION WHEN foreign_key_violation THEN RAISE NOTICE 'PASS: insurance authorization patient must match quote'; END;

 RAISE NOTICE 'PASS: quote, invoice, capture, refund, insurance temporarily persisted and validated';
END $test$;
