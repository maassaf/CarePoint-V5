import type { Prisma } from "@prisma/client";
import type {
  ProfessionalDecisionRequest,
  ProfessionalDecisionSnapshot,
  ProfessionalDecisionVerdict,
} from "./professional-decision.policy";

export type DecisionActor = { accountId: string; role: string };
export type ProfessionalDecisionResult = {
  appointmentId: string;
  appointmentStatus: string;
  professionalDecisionStatus: "ACCEPTED" | "DECLINED";
  decisionEventId: string;
  decidedAt: Date;
  decidedBy: string;
  compensationJobs: number;
  replayed: boolean;
};

export class ProfessionalDecisionRejection extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "ProfessionalDecisionRejection";
    this.code = code;
  }
}

type ClinicalAuditAdapter = {
  reserveIntegrityChainForSerializableTransaction(tx: Prisma.TransactionClient): Promise<void>;
  writeClinicalInTransaction(tx: Prisma.TransactionClient, input: {
    actorId: string; action: string; objectType: string; objectId: string;
    result: "SUCCESS"; metadata: Record<string, unknown>;
  }): Promise<void>;
};

type DecisionEvaluator = (snapshot: ProfessionalDecisionSnapshot) => ProfessionalDecisionVerdict;

/** Retry only PostgreSQL write conflicts: the callback creates a NEW transaction each time. */
export async function runSerializableDecisionWithRetry<T>(transaction: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await transaction();
    } catch (error) {
      if ((error as { code?: string })?.code !== "P2034" || attempt === 2) throw error;
    }
  }
  throw new Error("Unreachable serializable retry state");
}

/**
 * Transactional core. Must only be called inside a SERIALIZABLE Prisma transaction.
 * The provider identity and all business state are loaded after row locks; none
 * of the caller's appointment/provider fields are trusted.
 */
export async function persistProfessionalDecision(
  tx: Prisma.TransactionClient,
  audit: ClinicalAuditAdapter,
  evaluate: DecisionEvaluator,
  appointmentId: string,
  actor: DecisionActor,
  request: ProfessionalDecisionRequest,
  now = new Date(),
): Promise<ProfessionalDecisionResult> {
  if (!appointmentId?.trim() || !actor?.accountId?.trim()) {
    throw new ProfessionalDecisionRejection("INVALID_ID");
  }
  if (!request || typeof request !== "object") {
    throw new ProfessionalDecisionRejection("DECISION_INVALID");
  }
  if (actor.role !== "DOCTOR" && actor.role !== "OTHER_PROVIDER") {
    throw new ProfessionalDecisionRejection("NOT_PROVIDER");
  }

  // Reserve audit chain before the first business read in SERIALIZABLE mode.
  await audit.reserveIntegrityChainForSerializableTransaction(tx);
  await tx.$queryRaw`SELECT "id" FROM "Appointment" WHERE "id" = ${appointmentId} FOR UPDATE`;

  const appointment = await tx.appointment.findUnique({
    where: { id: appointmentId },
    include: { service: { select: { providerId: true, currency: true } } },
  });
  if (!appointment) throw new ProfessionalDecisionRejection("APPOINTMENT_NOT_FOUND");

  // The provider lock protects identity/status from changing during the decision.
  await tx.$queryRaw`SELECT "id" FROM "Provider" WHERE "id" = ${appointment.providerId} FOR UPDATE`;
  const provider = await tx.provider.findUnique({ where: { userId: actor.accountId } });
  if (!provider || provider.id !== appointment.providerId) {
    throw new ProfessionalDecisionRejection("PROVIDER_MISMATCH");
  }

  const [event, session, startedWorkflow] = await Promise.all([
    tx.appointmentProfessionalDecisionEvent.findUnique({ where: { appointmentId } }),
    tx.telehealthSession.findUnique({ where: { appointmentId }, select: { status: true, startedAt: true, endedAt: true } }),
    tx.providerWorkflowEvent.findFirst({
      where: {
        contextType: "APPOINTMENT", contextId: appointmentId,
        eventType: { in: [
          "HOME_VISIT_ARRIVED", "SERVICE_COMPLETION_CHECKLIST_CONFIRMED",
          "CLINIC_CHECKED_IN", "CLINIC_STARTED", "CLINIC_IN_PROGRESS",
        ] },
      },
      select: { id: true },
    }),
  ]);

  const careStarted = !!startedWorkflow || !!session?.startedAt || !!session?.endedAt
    || session?.status === "ACTIVE" || session?.status === "ENDED"
    || appointment.endsAt.getTime() <= now.getTime();
  const verdict = evaluate({
    actor,
    provider: { id: provider.id, userId: provider.userId, status: provider.status, class: provider.class },
    appointment: {
      id: appointment.id, providerId: appointment.providerId,
      serviceProviderId: appointment.service.providerId,
      status: appointment.status, professionalDecisionStatus: appointment.professionalDecisionStatus,
      careStarted,
    },
    event: event && {
      id: event.id, actorAccountId: event.actorAccountId,
      decision: event.decision, reason: event.reason, idempotencyKey: event.idempotencyKey,
    },
    request,
  });

  if (verdict.kind === "DENY") throw new ProfessionalDecisionRejection(verdict.reason);
  if (verdict.kind === "REPLAY") {
    if (!event) throw new ProfessionalDecisionRejection("DECISION_CONFLICT");
    const compensationJobs = await tx.professionalDeclineCompensationJob.count({
      where: { decisionEventId: event.id },
    });
    return {
      appointmentId, appointmentStatus: appointment.status,
      professionalDecisionStatus: event.decision as "ACCEPTED" | "DECLINED",
      decisionEventId: event.id, decidedAt: event.decidedAt,
      decidedBy: event.actorAccountId, compensationJobs, replayed: true,
    };
  }

  const decline = verdict.decision === "DECLINED";
  const changed = await tx.appointment.updateMany({
    where: {
      id: appointmentId,
      status: { in: ["REQUESTED", "CONFIRMED"] },
      professionalDecisionStatus: appointment.professionalDecisionStatus,
    },
    data: {
      professionalDecisionStatus: verdict.decision,
      ...(decline ? {
        status: "CANCELLED" as const,
        cancelledAt: now,
        cancellationReason: "PROFESSIONAL_DECLINED",
      } : {}),
    },
  });
  if (changed.count !== 1) throw new ProfessionalDecisionRejection("DECISION_CONFLICT");

  const terminal = await tx.appointmentProfessionalDecisionEvent.create({
    data: {
      appointmentId, providerId: provider.id, actorAccountId: actor.accountId,
      decision: verdict.decision, reason: verdict.reason,
      idempotencyKey: verdict.idempotencyKey,
    },
  });

  let compensationJobs = 0;
  if (decline) {
    if (appointment.slotId) {
      await tx.availabilitySlot.updateMany({
        where: { id: appointment.slotId, bookedCount: { gt: 0 } },
        data: { bookedCount: { decrement: 1 }, version: { increment: 1 } },
      });
    }

    // Only verified captures and insurer authorizations become refund/reversal
    // jobs. Unknown captured funds remain visible as FAILED reconciliation jobs.
    const invoice = await tx.invoice.findUnique({ where: { appointmentId } });
    let tracedCardMinor = 0;
    if (invoice) {
      const captures = await tx.paymentIntent.findMany({
        where: { invoiceId: invoice.id, status: "SUCCEEDED" },
      });
      for (const capture of captures) {
        const refunded = await tx.paymentRefund.findMany({
          where: { paymentIntentId: capture.id, status: "SUCCEEDED" },
        });
        const outstanding = Math.max(0,
          capture.amountMinor - refunded.reduce((sum, refund) => sum + refund.amountMinor, 0));
        tracedCardMinor += outstanding;
        if (!outstanding) continue;
        await tx.professionalDeclineCompensationJob.create({
          data: {
            decisionEventId: terminal.id, sourceKind: "CARD_PAYMENT",
            sourceRef: capture.id, amountMinor: outstanding, currency: capture.currency,
            status: "PENDING",
          },
        });
        compensationJobs++;
      }

      const unreconciled = Math.max(0,
        invoice.amountPaidMinor - invoice.amountRefundedMinor - tracedCardMinor);
      if (unreconciled) {
        await tx.professionalDeclineCompensationJob.create({
          data: {
            decisionEventId: terminal.id, sourceKind: "UNMATCHED_FINANCIAL_EXPOSURE",
            sourceRef: `invoice:${invoice.id}`, amountMinor: unreconciled,
            currency: invoice.currency, status: "FAILED",
            lastErrorCode: "UNMATCHED_CAPTURED_FUNDS",
          },
        });
        compensationJobs++;
      }
    }

    const authorizations = await tx.priorAuthorization.findMany({
      where: { appointmentId, status: "APPROVED" },
    });
    for (const authorization of authorizations) {
      const knownAmount = authorization.approvedAmountMinor != null && authorization.approvedAmountMinor > 0;
      await tx.professionalDeclineCompensationJob.create({
        data: {
          decisionEventId: terminal.id,
          sourceKind: "INSURANCE_AUTHORIZATION", sourceRef: authorization.id,
          amountMinor: knownAmount ? authorization.approvedAmountMinor! : 0,
          currency: invoice?.currency ?? appointment.service.currency,
          status: knownAmount ? "PENDING" : "FAILED",
          ...(!knownAmount ? { lastErrorCode: "AUTH_AMOUNT_UNKNOWN" } : {}),
        },
      });
      compensationJobs++;
    }
  }

  await audit.writeClinicalInTransaction(tx, {
    actorId: actor.accountId,
    action: decline ? "APPOINTMENT_PROFESSIONAL_DECLINED" : "APPOINTMENT_PROFESSIONAL_ACCEPTED",
    objectType: "APPOINTMENT", objectId: appointmentId, result: "SUCCESS",
    metadata: {
      providerId: provider.id, decisionEventId: terminal.id,
      professionalDecisionStatus: verdict.decision, compensationJobs,
    },
  });

  return {
    appointmentId,
    appointmentStatus: decline ? "CANCELLED" : appointment.status,
    professionalDecisionStatus: verdict.decision,
    decisionEventId: terminal.id,
    decidedAt: terminal.decidedAt,
    decidedBy: actor.accountId,
    compensationJobs,
    replayed: false,
  };
}
