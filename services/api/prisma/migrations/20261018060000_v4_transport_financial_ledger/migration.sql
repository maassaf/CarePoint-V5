-- Additive transport financial ledger. No APIs or dispatch enforcement yet.
CREATE UNIQUE INDEX "MedTransportRequest_id_patient_mode_key" ON "MedicalTransportRequest"("id","patientId","mode");
CREATE TYPE "TransportFinancialInsuranceStatus" AS ENUM ('PENDING','APPROVED','DENIED','EXPIRED','REVOKED');

CREATE TABLE "TransportFinancialQuote" (
  "id" TEXT PRIMARY KEY, "transportRequestId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL, "mode" "MedicalTransportMode" NOT NULL,
  "quoteVersion" INTEGER NOT NULL, "currency" TEXT NOT NULL,
  "totalMinor" INTEGER NOT NULL,
  "patientResponsibilityMinor" INTEGER NOT NULL,
  "insurerResponsibilityMinor" INTEGER NOT NULL,
  "validUntil" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportFinancialQuote_amount_ck" CHECK (
    "quoteVersion">=1 AND "totalMinor">0 AND
    "patientResponsibilityMinor">=0 AND "insurerResponsibilityMinor">=0 AND
    ("patientResponsibilityMinor"::bigint+"insurerResponsibilityMinor"::bigint)="totalMinor" AND
    "currency" ~ '^[A-Z]{3}$'
  ),
  CONSTRAINT "TransportFinancialQuote_request_fk" FOREIGN KEY ("transportRequestId","patientId","mode")
    REFERENCES "MedicalTransportRequest"("id","patientId","mode") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "TransportFinQuote_id_patient_currency_key" ON "TransportFinancialQuote"("id","patientId","currency");
CREATE UNIQUE INDEX "TransportFinQuote_invoice_values_key" ON "TransportFinancialQuote"("id","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor");
CREATE UNIQUE INDEX "TransportFinQuote_id_patient_key" ON "TransportFinancialQuote"("id","patientId");
CREATE UNIQUE INDEX "TransportFinancialQuote_transportRequestId_quoteVersion_key" ON "TransportFinancialQuote"("transportRequestId","quoteVersion");
CREATE INDEX "TransportFinancialQuote_patientId_createdAt_idx" ON "TransportFinancialQuote"("patientId","createdAt");

CREATE TYPE "TransportFinancialInvoiceStatus" AS ENUM ('OPEN','PAID','VOID','REFUNDED');
CREATE TABLE "TransportFinancialInvoice" (
  "id" TEXT PRIMARY KEY,
  "number" TEXT NOT NULL,
  "quoteId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "totalMinor" INTEGER NOT NULL,
  "patientResponsibilityMinor" INTEGER NOT NULL,
  "insurerResponsibilityMinor" INTEGER NOT NULL,
  "amountPaidMinor" INTEGER NOT NULL DEFAULT 0,
  "amountRefundedMinor" INTEGER NOT NULL DEFAULT 0,
  "balanceDueMinor" INTEGER NOT NULL,
  "status" "TransportFinancialInvoiceStatus" NOT NULL DEFAULT 'OPEN',
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TransportFinancialInvoice_valid_ck" CHECK (
    "totalMinor">0 AND "currency" ~ '^[A-Z]{3}$'
    AND "patientResponsibilityMinor">=0 AND "insurerResponsibilityMinor">=0
    AND "patientResponsibilityMinor"::bigint+"insurerResponsibilityMinor"::bigint="totalMinor"
    AND "amountPaidMinor">=0 AND "amountPaidMinor"<="patientResponsibilityMinor"
    AND "amountRefundedMinor">=0 AND "amountRefundedMinor"<="amountPaidMinor"
    AND "balanceDueMinor"::bigint=
      "patientResponsibilityMinor"::bigint-"amountPaidMinor"::bigint+"amountRefundedMinor"::bigint
    AND ("status"<>'PAID' OR "balanceDueMinor"=0)
  ),
  CONSTRAINT "TransportFinancialInvoice_quote_fk" FOREIGN KEY ("quoteId","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor")
    REFERENCES "TransportFinancialQuote"("id","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "TransportFinancialInvoice_number_key" ON "TransportFinancialInvoice"("number");
CREATE UNIQUE INDEX "TransportFinancialInvoice_quoteId_key" ON "TransportFinancialInvoice"("quoteId");
CREATE UNIQUE INDEX "TransportFinInvoice_quote_ident_key" ON "TransportFinancialInvoice"("quoteId","patientId","currency","totalMinor","patientResponsibilityMinor","insurerResponsibilityMinor");
CREATE INDEX "TransportFinancialInvoice_patientId_issuedAt_idx" ON "TransportFinancialInvoice"("patientId","issuedAt");
CREATE INDEX "TransportFinancialInvoice_status_issuedAt_idx" ON "TransportFinancialInvoice"("status","issuedAt");

CREATE TABLE "TransportFinancialCapture" (
  "id" TEXT PRIMARY KEY, "quoteId" TEXT NOT NULL, "patientId" TEXT NOT NULL,
  "gateway" TEXT NOT NULL, "externalIntentRef" TEXT NOT NULL,
  "externalReceiptRef" TEXT NOT NULL, "currency" TEXT NOT NULL,
  "amountMinor" INTEGER NOT NULL, "verifiedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportFinancialCapture_amount_ck" CHECK (
    "amountMinor">0 AND "currency" ~ '^[A-Z]{3}$' AND
    length("gateway") BETWEEN 1 AND 120 AND
    length("externalIntentRef") BETWEEN 1 AND 180 AND
    length("externalReceiptRef") BETWEEN 1 AND 180
  ),
  CONSTRAINT "TransportFinancialCapture_quote_fk" FOREIGN KEY ("quoteId","patientId","currency")
    REFERENCES "TransportFinancialQuote"("id","patientId","currency") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "TransportFinCapture_id_currency_key" ON "TransportFinancialCapture"("id","currency");
CREATE UNIQUE INDEX "TransportFinancialCapture_externalIntentRef_key" ON "TransportFinancialCapture"("externalIntentRef");
CREATE UNIQUE INDEX "TransportFinancialCapture_externalReceiptRef_key" ON "TransportFinancialCapture"("externalReceiptRef");
CREATE INDEX "TransportFinancialCapture_quoteId_verifiedAt_idx" ON "TransportFinancialCapture"("quoteId","verifiedAt");
CREATE INDEX "TransportFinancialCapture_patientId_verifiedAt_idx" ON "TransportFinancialCapture"("patientId","verifiedAt");

CREATE TABLE "TransportFinancialRefund" (
  "id" TEXT PRIMARY KEY, "captureId" TEXT NOT NULL,
  "gateway" TEXT NOT NULL, "externalRefundRef" TEXT NOT NULL,
  "currency" TEXT NOT NULL, "amountMinor" INTEGER NOT NULL,
  "verifiedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportFinancialRefund_amount_ck" CHECK (
    "amountMinor">0 AND "currency" ~ '^[A-Z]{3}$' AND
    length("gateway") BETWEEN 1 AND 120 AND
    length("externalRefundRef") BETWEEN 1 AND 180
  ),
  CONSTRAINT "TransportFinancialRefund_capture_fk" FOREIGN KEY ("captureId","currency")
    REFERENCES "TransportFinancialCapture"("id","currency") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "TransportFinancialRefund_externalRefundRef_key" ON "TransportFinancialRefund"("externalRefundRef");
CREATE INDEX "TransportFinancialRefund_captureId_verifiedAt_idx" ON "TransportFinancialRefund"("captureId","verifiedAt");

CREATE TABLE "TransportFinancialInsuranceAuthorization" (
  "id" TEXT PRIMARY KEY, "quoteId" TEXT NOT NULL, "patientId" TEXT NOT NULL,
  "insurer" TEXT NOT NULL, "externalAuthorizationRef" TEXT NOT NULL,
  "status" "TransportFinancialInsuranceStatus" NOT NULL,
  "approvedAmountMinor" INTEGER NOT NULL, "validUntil" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TransportFinancialInsuranceAuthorization_amount_ck" CHECK (
    "approvedAmountMinor">=0 AND length("insurer") BETWEEN 1 AND 120
    AND length("externalAuthorizationRef") BETWEEN 1 AND 180
  ),
  CONSTRAINT "TransportFinancialInsuranceAuthorization_quote_fk" FOREIGN KEY ("quoteId","patientId")
    REFERENCES "TransportFinancialQuote"("id","patientId") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "TransportFinInsurance_externalRef_key" ON "TransportFinancialInsuranceAuthorization"("externalAuthorizationRef");
CREATE INDEX "TransportFinancialInsuranceAuthorization_quoteId_verifiedAt_idx" ON "TransportFinancialInsuranceAuthorization"("quoteId","verifiedAt");
CREATE INDEX "TransportFinInsurance_patient_verified_idx" ON "TransportFinancialInsuranceAuthorization"("patientId","verifiedAt");
