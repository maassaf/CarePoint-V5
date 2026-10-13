/**
 * Fail-closed telemedicine clearance. No unverified emergency, insurance, or
 * free-care override is inferred from a service name, role or environment.
 */
export type ClearanceReason =
  | "CLEARED" | "APPOINTMENT_NOT_CONFIRMED" | "BILLING_RECORD_MISSING"
  | "BILLING_INCONSISTENT" | "INVOICE_NOT_PAYABLE" | "PATIENT_PAYMENT_PENDING"
  | "PATIENT_PAYMENT_UNVERIFIED" | "REFUND_REQUIRES_REVIEW"
  | "COVERAGE_NOT_ACTIVE" | "ELIGIBILITY_NOT_CONFIRMED"
  | "PRIOR_AUTHORIZATION_NOT_CONFIRMED";

export type ClearanceDecision = { cleared: boolean; reason: ClearanceReason };
type Snapshot = {
  appointmentId: string; patientId: string; providerId: string;
  serviceId: string; modality: string; totalMinor: number; currency: string;
};
type Invoice = {
  id: string; appointmentId: string; patientId: string; providerId: string;
  currency: string; totalMinor: number; patientResponsibilityMinor: number;
  insurerResponsibilityMinor: number; amountPaidMinor: number;
  amountRefundedMinor: number; balanceDueMinor: number; status: string;
};
type Receipt = {
  invoiceId: string; patientId: string; providerId: string;
  amountMinor: number; currency: string;
};
type Coverage = {
  id: string; patientId: string; status: string;
  effectiveFrom: Date | null; effectiveUntil: Date | null;
};
type Eligibility = {
  appointmentId: string; coverageId: string; patientId: string;
  status: string; estimatedPatientMinor: number | null;
  estimatedInsurerMinor: number | null; expiresAt: Date | null;
};
type Authorization = {
  appointmentId: string; coverageId: string; patientId: string;
  status: string; approvedAmountMinor: number | null;
  validUntil: Date | null;
};
export type ClearanceEvidence = {
  appointment: { id: string; patientId: string; providerId: string;
    serviceId: string; modality: string; status: string };
  snapshot: Snapshot | null;
  invoice: Invoice | null;
  receipts: readonly Receipt[];
  /** Number of unresolved refund requests for this exact invoice. Required fail-closed input. */
  pendingRefundCount: number;
  coverage: Coverage | null;
  eligibility: Eligibility | null;
  authorization: Authorization | null;
  now: Date;
};
const deny = (reason: ClearanceReason): ClearanceDecision => ({ cleared: false, reason });
const cleared: ClearanceDecision = { cleared: true, reason: "CLEARED" };
const isNonnegativeInt = (number: number): boolean =>
  Number.isSafeInteger(number) && number >= 0;
function sameDayOrAfter(date: Date, now: Date): boolean {
  return date.getTime() >= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}
function sameDayOrBefore(date: Date, now: Date): boolean {
  return date.getTime() <= Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

const CLINICAL_SCHEDULED_MODALITIES = new Set(["TELEMEDICINE", "CLINIC", "HOME_VISIT"]);

/**
 * Pure financial clearance policy. Keep the established telemedicine caller
 * narrowly restricted to telemedicine; other modalities require their own
 * authorized service-start integration and must never reuse a telemedicine
 * room token as an access bypass.
 */
export function decideTelehealthFinancialClearance(e: ClearanceEvidence): ClearanceDecision {
  return decideFinancialClearance(e, new Set(["TELEMEDICINE"]));
}

/** A policy-only decision for future clinic/home service-start boundaries.
 * A positive result alone never starts a visit or modifies payment state.
 */
export function decideScheduledCareFinancialClearance(e: ClearanceEvidence): ClearanceDecision {
  return decideFinancialClearance(e, CLINICAL_SCHEDULED_MODALITIES);
}

function decideFinancialClearance(e: ClearanceEvidence, allowedModalities: ReadonlySet<string>): ClearanceDecision {
  const { appointment: a, snapshot: s, invoice: i, now } = e;
  if (a.status !== "CONFIRMED" || !allowedModalities.has(a.modality)) return deny("APPOINTMENT_NOT_CONFIRMED");
  if (!i || !s) return deny("BILLING_RECORD_MISSING");
  if (
    s.appointmentId !== a.id || i.appointmentId !== a.id ||
    s.patientId !== a.patientId || i.patientId !== a.patientId ||
    s.providerId !== a.providerId || i.providerId !== a.providerId ||
    s.serviceId !== a.serviceId || s.modality !== a.modality ||
    s.currency !== i.currency || s.totalMinor !== i.totalMinor ||
    ![s.totalMinor, i.totalMinor, i.patientResponsibilityMinor,
      i.insurerResponsibilityMinor, i.amountPaidMinor, i.amountRefundedMinor,
      i.balanceDueMinor].every(isNonnegativeInt) ||
    i.patientResponsibilityMinor + i.insurerResponsibilityMinor !== i.totalMinor ||
    i.amountPaidMinor > i.patientResponsibilityMinor ||
    i.balanceDueMinor !== i.patientResponsibilityMinor - i.amountPaidMinor
  ) return deny("BILLING_INCONSISTENT");
  if (i.status === "VOID" || i.status === "REFUNDED") return deny("INVOICE_NOT_PAYABLE");
  if (!Number.isSafeInteger(e.pendingRefundCount) || e.pendingRefundCount < 0) return deny("BILLING_INCONSISTENT");
  // A gateway refund may have succeeded before invoice/ledger settlement.
  // Never let an otherwise PAID invoice conceal an unresolved refund.
  if (e.pendingRefundCount > 0 || i.amountRefundedMinor !== 0) return deny("REFUND_REQUIRES_REVIEW");
  if (i.balanceDueMinor !== 0 || i.amountPaidMinor !== i.patientResponsibilityMinor) {
    return deny("PATIENT_PAYMENT_PENDING");
  }
  if (i.status !== "PAID") return deny("BILLING_INCONSISTENT");
  if (
    e.receipts.some(r =>
      r.invoiceId !== i.id || r.patientId !== a.patientId ||
      r.providerId !== a.providerId || r.currency !== i.currency ||
      !isNonnegativeInt(r.amountMinor)) ||
    e.receipts.reduce((sum, r) => sum + r.amountMinor, 0) !== i.amountPaidMinor
  ) return deny("PATIENT_PAYMENT_UNVERIFIED");

  // Explicit zero-priced service is valid without patient payment or insurance.
  if (i.totalMinor === 0) return cleared;
  if (i.insurerResponsibilityMinor === 0) return cleared;

  const c = e.coverage;
  if (!c || c.patientId !== a.patientId || c.status !== "ACTIVE" ||
      (c.effectiveFrom && !sameDayOrBefore(c.effectiveFrom, now)) ||
      (c.effectiveUntil && !sameDayOrAfter(c.effectiveUntil, now))) {
    return deny("COVERAGE_NOT_ACTIVE");
  }
  const eligibility = e.eligibility;
  if (!eligibility || eligibility.appointmentId !== a.id ||
      eligibility.patientId !== a.patientId ||
      eligibility.coverageId !== c.id || eligibility.status !== "ELIGIBLE" ||
      (eligibility.expiresAt && eligibility.expiresAt <= now) ||
      eligibility.estimatedPatientMinor !== i.patientResponsibilityMinor ||
      eligibility.estimatedInsurerMinor !== i.insurerResponsibilityMinor) {
    return deny("ELIGIBILITY_NOT_CONFIRMED");
  }
  const auth = e.authorization;
  if (!auth || auth.appointmentId !== a.id || auth.patientId !== a.patientId ||
      auth.coverageId !== c.id || !["APPROVED", "NOT_REQUIRED"].includes(auth.status) ||
      (auth.validUntil && auth.validUntil <= now) ||
      (auth.status === "APPROVED" &&
        (!isNonnegativeInt(auth.approvedAmountMinor ?? -1) ||
          (auth.approvedAmountMinor ?? 0) < i.insurerResponsibilityMinor))) {
    return deny("PRIOR_AUTHORIZATION_NOT_CONFIRMED");
  }
  return cleared;
}
