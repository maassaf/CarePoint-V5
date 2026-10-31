/**
 * Deterministic preflight for an immutable provider decision. The caller must
 * construct this snapshot from authoritative rows inside its write transaction.
 * It never performs authorization based on client-supplied provider identifiers.
 */
export type ProfessionalDecisionRequest = {
  decision: string;
  reason?: string | null;
  idempotencyKey: string;
};

export type ProfessionalDecisionSnapshot = {
  actor: { accountId: string; role: string };
  provider: { id: string; userId: string | null; status: string; class: string };
  appointment: {
    id: string;
    providerId: string;
    serviceProviderId: string;
    status: string;
    professionalDecisionStatus: string | null;
    careStarted: boolean;
  };
  event: {
    id: string;
    actorAccountId: string;
    decision: string;
    reason: string | null;
    idempotencyKey: string;
  } | null;
  request: ProfessionalDecisionRequest;
};

export type ProfessionalDecisionDenyReason =
  | "NOT_PROVIDER"
  | "PROVIDER_MISMATCH"
  | "PROVIDER_INACTIVE"
  | "PROVIDER_ROLE_MISMATCH"
  | "SERVICE_MISMATCH"
  | "APPOINTMENT_NOT_ACTIVE"
  | "CARE_ALREADY_STARTED"
  | "DECLINE_REASON_REQUIRED"
  | "REASON_INVALID"
  | "DECISION_INVALID"
  | "IDEMPOTENCY_KEY_INVALID"
  | "DECISION_CONFLICT";

export type ProfessionalDecisionVerdict =
  | { kind: "DENY"; reason: ProfessionalDecisionDenyReason }
  | { kind: "REPLAY"; eventId: string }
  | { kind: "APPLY"; decision: "ACCEPTED" | "DECLINED"; reason: string | null; idempotencyKey: string };

const deny = (reason: ProfessionalDecisionDenyReason): ProfessionalDecisionVerdict => ({
  kind: "DENY", reason,
});

export function evaluateProfessionalDecision(snapshot: ProfessionalDecisionSnapshot): ProfessionalDecisionVerdict {
  const { actor, provider, appointment, request, event } = snapshot;

  if (actor.role !== "DOCTOR" && actor.role !== "OTHER_PROVIDER") return deny("NOT_PROVIDER");
  if (provider.userId !== actor.accountId || appointment.providerId !== provider.id) {
    return deny("PROVIDER_MISMATCH");
  }
  if (provider.status !== "ACTIVE") return deny("PROVIDER_INACTIVE");
  if (provider.class !== actor.role) return deny("PROVIDER_ROLE_MISMATCH");
  if (appointment.serviceProviderId !== provider.id) return deny("SERVICE_MISMATCH");

  if (request.decision !== "ACCEPTED" && request.decision !== "DECLINED") {
    return deny("DECISION_INVALID");
  }
  if (typeof request.idempotencyKey !== "string"
      || request.idempotencyKey.length < 8 || request.idempotencyKey.length > 128
      || request.idempotencyKey.trim() !== request.idempotencyKey) {
    return deny("IDEMPOTENCY_KEY_INVALID");
  }

  if (request.reason != null && typeof request.reason !== "string") return deny("REASON_INVALID");
  const reason = typeof request.reason === "string" ? request.reason.trim() : null;
  if (request.decision === "DECLINED" && !reason) return deny("DECLINE_REASON_REQUIRED");
  if ((reason && (reason.length > 500 || /[\u0000-\u001f\u007f]/.test(reason)))
      || (request.decision === "ACCEPTED" && !!reason)) {
    return deny("REASON_INVALID");
  }
  const normalizedReason = request.decision === "DECLINED" ? reason : null;

  // A retry may arrive after an earlier decline has already cancelled the
  // appointment. Preserve the original result and never reapply side effects.
  if (event) {
    if (appointment.professionalDecisionStatus !== event.decision) return deny("DECISION_CONFLICT");
    if (event.actorAccountId === actor.accountId
        && event.decision === request.decision
        && event.reason === normalizedReason
        && event.idempotencyKey === request.idempotencyKey) {
      return { kind: "REPLAY", eventId: event.id };
    }
    return deny("DECISION_CONFLICT");
  }

  if (appointment.status !== "REQUESTED" && appointment.status !== "CONFIRMED") {
    return deny("APPOINTMENT_NOT_ACTIVE");
  }
  if (appointment.careStarted) return deny("CARE_ALREADY_STARTED");
  if (appointment.professionalDecisionStatus === "ACCEPTED"
      || appointment.professionalDecisionStatus === "DECLINED") {
    return deny("DECISION_CONFLICT");
  }

  return {
    kind: "APPLY", decision: request.decision,
    reason: normalizedReason, idempotencyKey: request.idempotencyKey,
  };
}
