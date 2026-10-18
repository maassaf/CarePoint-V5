/**
 * Pure verification policy for scheduled GROUND/AIR transport (#39).
 *
 * This is NOT a payment gateway, invoice API or dispatch authorization.
 * Callers must first read durable records verified by the billing subsystem,
 * never accept these objects directly from a patient, provider or dispatcher.
 * Until those records are modelled and connected transactionally to all
 * MedicalTransportRequest status transitions, the dispatch gate remains BLOCKED.
 */
export interface TransportPriceSnapshot {
  transportRequestId: string;
  patientId: string;
  mode: "GROUND" | "AIR";
  totalMinor: number;
  currency: string;
  validUntil: Date;
  patientResponsibilityMinor: number;
  insurerResponsibilityMinor: number;
  quoteVersion: number;
}

export interface VerifiedTransportReceipt {
  receiptId: string;
  intentId: string;
  transportRequestId: string;
  patientId: string;
  currency: string;
  status: "SUCCEEDED" | "FAILED" | "PROCESSING" | "REFUNDED";
  amountMinor: number;
  refundedMinor: number;
}

export interface VerifiedTransportInsurance {
  transportRequestId: string;
  patientId: string;
  approvedAmountMinor: number;
  status: "APPROVED" | "DENIED" | "PENDING" | "EXPIRED" | "REVOKED";
  authorizationId: string;
  validUntil: Date;
}

export interface ScheduledTransportFinancialEvidence {
  request: { id: string; patientId: string; mode: "GROUND" | "AIR"; status: string };
  quote: TransportPriceSnapshot | null;
  receipts: readonly VerifiedTransportReceipt[];
  insurance: VerifiedTransportInsurance | null;
}

export type TransportFinancialDecision = Readonly<{
  cleared: boolean;
  reason: string;
  patientPaidMinor: number;
  insurerApprovedMinor: number;
}>;

const BLOCKED = (reason: string): TransportFinancialDecision =>
  ({ cleared: false, reason, patientPaidMinor: 0, insurerApprovedMinor: 0 });

function safeMoney(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** Prove exact card/insurance/coplay coverage; fail closed on missing evidence. */
export function assessScheduledTransportFinancialClearance(
  evidence: ScheduledTransportFinancialEvidence,
  now: Date = new Date(),
): TransportFinancialDecision {
  const { request, quote, receipts, insurance } = evidence;
  if (request.status !== "REQUESTED" && request.status !== "ASSIGNED")
    return BLOCKED("TRANSPORT_STATUS_NOT_ELIGIBLE");
  if (!quote) return BLOCKED("MISSING_VERIFIED_TRANSPORT_QUOTE");
  if (quote.transportRequestId !== request.id || quote.patientId !== request.patientId ||
      quote.mode !== request.mode || !Number.isSafeInteger(quote.quoteVersion) || quote.quoteVersion < 1)
    return BLOCKED("QUOTE_IDENTITY_MISMATCH");
  if (!/^[A-Z]{3}$/.test(quote.currency) || !Number.isFinite(now.getTime()) ||
      !(quote.validUntil instanceof Date) || !Number.isFinite(quote.validUntil.getTime()) ||
      quote.validUntil <= now)
    return BLOCKED("INVALID_OR_EXPIRED_QUOTE");
  if (!safeMoney(quote.totalMinor) || quote.totalMinor === 0 ||
      !safeMoney(quote.patientResponsibilityMinor) || !safeMoney(quote.insurerResponsibilityMinor) ||
      quote.patientResponsibilityMinor + quote.insurerResponsibilityMinor !== quote.totalMinor)
    return BLOCKED("QUOTE_ALLOCATION_MISMATCH");

  let insured = 0;
  if (quote.insurerResponsibilityMinor > 0) {
    if (!insurance || insurance.status !== "APPROVED" ||
        insurance.transportRequestId !== request.id ||
        insurance.patientId !== request.patientId ||
        !insurance.authorizationId.trim() ||
        !(insurance.validUntil instanceof Date) ||
        !Number.isFinite(insurance.validUntil.getTime()) || insurance.validUntil <= now ||
        insurance.approvedAmountMinor !== quote.insurerResponsibilityMinor)
      return BLOCKED("UNVERIFIED_OR_EXPIRED_INSURANCE");
    insured = insurance.approvedAmountMinor;
  } else if (insurance && insurance.status === "APPROVED" && insurance.approvedAmountMinor !== 0) {
    return BLOCKED("UNEXPECTED_INSURER_PAYMENT");
  }

  let paid = 0;
  const receiptIds = new Set<string>();
  const intentIds = new Set<string>();
  for (const receipt of receipts) {
    if (receipt.status !== "SUCCEEDED" ||
        !receipt.receiptId.trim() || !receipt.intentId.trim() ||
        receiptIds.has(receipt.receiptId) || intentIds.has(receipt.intentId) ||
        receipt.transportRequestId !== request.id || receipt.patientId !== request.patientId ||
        receipt.currency !== quote.currency ||
        !safeMoney(receipt.amountMinor) || !safeMoney(receipt.refundedMinor) ||
        receipt.refundedMinor > receipt.amountMinor)
      return BLOCKED("INVALID_PAYMENT_RECEIPT");
    receiptIds.add(receipt.receiptId);
    intentIds.add(receipt.intentId);
    paid += receipt.amountMinor - receipt.refundedMinor;
    if (!Number.isSafeInteger(paid)) return BLOCKED("INVALID_PAYMENT_RECEIPT");
  }
  if (paid !== quote.patientResponsibilityMinor)
    return BLOCKED("PATIENT_BALANCE_NOT_FULLY_SETTLED");
  return { cleared: true, reason: "VERIFIED_FINANCIAL_CLEARANCE", patientPaidMinor: paid, insurerApprovedMinor: insured };
}
