/**
 * Single, fail-closed care-start decision matrix. All snapshot members are
 * server-owned. In particular, modalityRequirements is NEVER supplied by a
 * client; the authoritative modality adapter must establish those checks.
 *
 * This pure rule does not issue tokens, move workflow states or grant access;
 * its caller must also check authorization and re-evaluate at the actual start.
 */
export type CareStartAction = "VIDEO_JOIN" | "HOME_ARRIVAL" | "CLINIC_START";

export type CareStartInput = {
  action: string;
  appointment: {
    id: string;
    status: string;
    modality: string;
    professionalDecisionStatus: string | null;
  };
  financialClearance: { cleared: boolean; reason: string };
  modalityRequirements?: { satisfied: boolean; reason: string };
  /** The caller reads this from V4-only server configuration, not user input. */
  enforceProfessionalAcceptance: boolean;
};

export type CareStartDecision = {
  appointmentId: string;
  allowed: boolean;
  reason: string;
};

const ACTION_MODALITY: Record<CareStartAction, string> = {
  VIDEO_JOIN: "TELEMEDICINE",
  HOME_ARRIVAL: "HOME_VISIT",
  CLINIC_START: "CLINIC",
};

/** A positive result is valid only with verified finance and modality checks. */
export function evaluateCareStart(e: CareStartInput): CareStartDecision {
  const appointmentId = e.appointment.id;
  const deny = (reason: string): CareStartDecision => ({ appointmentId, allowed: false, reason });
  if (!Object.prototype.hasOwnProperty.call(ACTION_MODALITY, e.action)) return deny("ACTION_INVALID");
  if (e.appointment.modality !== ACTION_MODALITY[e.action as CareStartAction]) return deny("MODALITY_MISMATCH");

  // A final professional rejection is always binding, even before the invoice
  // or cancellation ledger catches up and even with an inactive rollout flag.
  if (e.appointment.professionalDecisionStatus === "DECLINED") return deny("PROFESSIONAL_DECLINED");
  if (e.appointment.status !== "CONFIRMED") return deny("APPOINTMENT_NOT_CONFIRMED");
  if (e.enforceProfessionalAcceptance !== false
      && e.appointment.professionalDecisionStatus !== "ACCEPTED") {
    return deny("PROFESSIONAL_ACCEPTANCE_PENDING");
  }
  if (e.financialClearance.cleared !== true) {
    return deny(e.financialClearance.reason || "FINANCIAL_CLEARANCE_UNVERIFIED");
  }
  if (e.financialClearance.reason !== "CLEARED") return deny("FINANCIAL_CLEARANCE_UNVERIFIED");
  if (e.modalityRequirements?.satisfied !== true) {
    return deny(e.modalityRequirements?.satisfied === false && e.modalityRequirements.reason
      ? e.modalityRequirements.reason : "MODALITY_REQUIREMENTS_UNVERIFIED");
  }
  if (e.modalityRequirements.reason !== "READY") return deny("MODALITY_REQUIREMENTS_UNVERIFIED");
  return { appointmentId, allowed: true, reason: "CLEARED" };
}
