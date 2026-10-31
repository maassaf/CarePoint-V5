import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthPrincipal } from "@carepoint/identity";
import { DatabaseAuditService } from "../../infrastructure/audit/audit.service";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import {
  evaluateProfessionalDecision,
  type ProfessionalDecisionRequest,
} from "./professional-decision.policy";
import {
  persistProfessionalDecision,
  ProfessionalDecisionRejection,
  runSerializableDecisionWithRetry,
  type ProfessionalDecisionResult,
} from "./professional-decision.transaction";

/**
 * V4-only domain operation. The REST route and feature activation are wired in
 * subsequent tasks; this service does not change legacy V3 or deployed V4 flows.
 */
@Injectable()
export class ProfessionalDecisionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: DatabaseAuditService,
  ) {}

  async decideAppointment(
    appointmentId: string,
    actor: AuthPrincipal,
    input: ProfessionalDecisionRequest,
  ): Promise<ProfessionalDecisionResult> {
    try {
      return await runSerializableDecisionWithRetry(() => this.prisma.$transaction(
        (tx) => persistProfessionalDecision(
          tx, this.audit, evaluateProfessionalDecision, appointmentId,
          { accountId: actor.accountId, role: actor.role }, input,
        ),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ));
    } catch (error) {
      if (error instanceof ProfessionalDecisionRejection) {
        if (error.code === "APPOINTMENT_NOT_FOUND") throw new NotFoundException("Appointment not found.");
        if (["NOT_PROVIDER", "PROVIDER_MISMATCH", "PROVIDER_INACTIVE", "PROVIDER_ROLE_MISMATCH", "SERVICE_MISMATCH"].includes(error.code)) {
          throw new ForbiddenException("A currently assigned and active provider is required.");
        }
        if (["INVALID_ID", "DECLINE_REASON_REQUIRED", "REASON_INVALID", "DECISION_INVALID", "IDEMPOTENCY_KEY_INVALID"].includes(error.code)) {
          throw new BadRequestException(error.code);
        }
        throw new ConflictException(error.code);
      }
      if ((error as { code?: string })?.code === "P2002") {
        throw new ConflictException("DECISION_CONFLICT");
      }
      throw error;
    }
  }
}
