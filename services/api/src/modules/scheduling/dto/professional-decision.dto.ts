import { BadRequestException } from "@nestjs/common";
import type { ProfessionalDecisionRequest } from "../professional-decision.policy";

/** The provider ID and acting user are intentionally never accepted from JSON. */
export type ProfessionalDecisionBody = {
  decision: "ACCEPTED" | "DECLINED";
  reason?: string | null;
  idempotencyKey: string;
};

const allowedFields = new Set(["decision", "reason", "idempotencyKey"]);

/** Strict public JSON contract; domain validation is repeated inside the DB TX. */
export function parseProfessionalDecisionBody(value: unknown): ProfessionalDecisionRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BadRequestException("DECISION_PAYLOAD_INVALID");
  }
  const fields = value as Record<string, unknown>;
  if (Object.keys(value).some((key) => !allowedFields.has(key))) {
    throw new BadRequestException("DECISION_PAYLOAD_INVALID");
  }
  if (fields.decision !== "ACCEPTED" && fields.decision !== "DECLINED") {
    throw new BadRequestException("DECISION_INVALID");
  }
  if (typeof fields.idempotencyKey !== "string" || fields.idempotencyKey.length < 8
      || fields.idempotencyKey.length > 128 || fields.idempotencyKey.trim() !== fields.idempotencyKey
      || /[\u0000-\u001f\u007f]/.test(fields.idempotencyKey)) {
    throw new BadRequestException("IDEMPOTENCY_KEY_INVALID");
  }
  if (fields.reason != null && typeof fields.reason !== "string") {
    throw new BadRequestException("REASON_INVALID");
  }
  const reason = typeof fields.reason === "string" ? fields.reason.trim() : null;
  if (fields.decision === "DECLINED" && !reason) {
    throw new BadRequestException("DECLINE_REASON_REQUIRED");
  }
  if ((reason && (reason.length > 500 || /[\u0000-\u001f\u007f]/.test(reason)))
      || (fields.decision === "ACCEPTED" && !!reason)) {
    throw new BadRequestException("REASON_INVALID");
  }
  return {
    decision: fields.decision,
    idempotencyKey: fields.idempotencyKey,
    ...(fields.decision === "DECLINED" ? { reason } : {}),
  };
}
