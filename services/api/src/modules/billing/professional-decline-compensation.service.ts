import { Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { PaymentGatewayService } from "./payment-gateway.service";
import { InsuranceGatewayService } from "./insurance-gateway.service";
import { BillingService } from "./billing.service";

type CompensationStatus = "PENDING" | "SUCCEEDED" | "FAILED";
type AggregateCompensationStatus = CompensationStatus | "PARTIAL";

export interface CompensationResult {
  jobId: string;
  sourceKind: string;
  amountMinor: number;
  currency: string;
  status: CompensationStatus;
  externalRef?: string;
}

type DeclineJob = {
  id: string;
  decisionEventId: string;
  sourceKind: string;
  sourceRef: string;
  amountMinor: number;
  currency: string;
  status: string;
  attemptCount: number;
  externalRef?: string | null;
  decisionEvent: { appointmentId: string; providerId: string; decision: string };
};

/**
 * One outbox job is one real financial source. This service is invoked only
 * by trusted workers; no HTTP endpoint lets a client choose a job to refund.
 * Gateway calls must stay outside database transactions. Task 9 owns leases,
 * scheduled retries and operational alerting.
 */
@Injectable()
export class ProfessionalDeclineCompensationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentGatewayService,
    private readonly insurance: InsuranceGatewayService,
    private readonly billing: BillingService,
  ) {}

  async compensateDecline(jobId: string): Promise<CompensationResult> {
    const job = await this.prisma.professionalDeclineCompensationJob.findUnique({
      where: { id: jobId }, include: { decisionEvent: true },
    }) as DeclineJob | null;
    if (!job) throw new NotFoundException("Decline compensation job not found.");
    const present = (status: CompensationStatus, externalRef?: string | null): CompensationResult => ({
      jobId: job.id, sourceKind: job.sourceKind, amountMinor: job.amountMinor, currency: job.currency,
      status, ...(externalRef ? { externalRef } : {}),
    });
    if (job.status === "SUCCEEDED") return present("SUCCEEDED", job.externalRef);
    // A prior attempt is owned by another worker, or is a recorded exception.
    // Task 9 explicitly requeues failed/expired jobs after reconciliation.
    if (job.status !== "PENDING") return present(job.status === "FAILED" ? "FAILED" : "PENDING", job.externalRef);

    const attemptCount = job.attemptCount + 1;
    const configuredLeaseSeconds = Number(process.env.CAREPOINT_V4_COMPENSATION_LEASE_SECONDS ?? "180");
    const leaseSeconds = Number.isSafeInteger(configuredLeaseSeconds)
      && configuredLeaseSeconds >= 60 && configuredLeaseSeconds <= 1_800 ? configuredLeaseSeconds : 180;
    const claimed = await this.prisma.professionalDeclineCompensationJob.updateMany({
      where: { id: job.id, status: "PENDING" },
      data: { status: "PROCESSING", attemptCount: { increment: 1 },
        leaseUntil: new Date(Date.now() + leaseSeconds * 1000), lastErrorCode: null },
    });
    if (claimed.count !== 1) return present("PENDING", job.externalRef);

    try {
      if (job.decisionEvent?.decision !== "DECLINED") throw new Error("NOT_DECLINED_DECISION");
      if (!Number.isSafeInteger(job.amountMinor) || job.amountMinor <= 0 || !/^[A-Z]{3}$/.test(job.currency)) {
        throw new Error("INVALID_COMPENSATION_AMOUNT");
      }
      if (job.sourceKind === "CARD_PAYMENT") {
        const result = await this.compensateCard(job);
        await this.finishJob(job.id, result.status, result.externalRef, attemptCount);
        return present(result.status, result.externalRef);
      }
      if (job.sourceKind === "INSURANCE_AUTHORIZATION") {
        const result = await this.compensateInsurance(job);
        if (result.status === "SUCCEEDED") {
          // A gateway acknowledgement without a traceable reversal reference
          // must never cancel the authorization or close the financial outbox.
          const externalRef = result.externalRef;
          if (!externalRef) throw new Error("INSURANCE_REVERSAL_REFERENCE_MISSING");
          // The local insurer state and the outbox success are one atomic ack.
          await this.prisma.$transaction(async tx => {
            const changed = await tx.priorAuthorization.updateMany({
              where: { id: job.sourceRef, status: "APPROVED" }, data: { status: "CANCELLED" },
            });
            if (changed.count !== 1) throw new Error("AUTHORIZATION_STATE_CHANGED");
            const acknowledged = await tx.professionalDeclineCompensationJob.updateMany({
              where: { id: job.id, status: "PROCESSING", attemptCount },
              data: { status: "SUCCEEDED", externalRef, leaseUntil: null, lastErrorCode: null },
            });
            if (acknowledged.count !== 1) throw new Error("COMPENSATION_CLAIM_LOST");
          });
        } else {
          await this.finishJob(job.id, result.status, result.externalRef, attemptCount);
        }
        return present(result.status, result.externalRef);
      }
      throw new Error("UNMATCHED_FINANCIAL_EXPOSURE");
    } catch (error) {
      const code = error instanceof Error && /^[A-Z][A-Z0-9_]{3,80}$/.test(error.message)
        ? error.message : "COMPENSATION_PROVIDER_OR_RECONCILIATION_FAILED";
      await this.prisma.professionalDeclineCompensationJob.updateMany({
        where: { id: job.id, status: "PROCESSING", attemptCount },
        data: { status: "FAILED", leaseUntil: null, lastErrorCode: code },
      });
      return present("FAILED");
    }
  }

  async compensationSummary(decisionEventId: string): Promise<{
    status: AggregateCompensationStatus; totalLegs: number; settledLegs: number;
  }> {
    const event = await this.prisma.appointmentProfessionalDecisionEvent.findUnique({
      where: { id: decisionEventId }, select: { id: true, decision: true },
    });
    if (!event || event.decision !== "DECLINED") {
      throw new NotFoundException("Declined appointment decision not found.");
    }
    const jobs = await this.prisma.professionalDeclineCompensationJob.findMany({ where: { decisionEventId } });
    const settledLegs = jobs.filter(job => job.status === "SUCCEEDED").length;
    const status: AggregateCompensationStatus = settledLegs === jobs.length ? "SUCCEEDED"
      : settledLegs > 0 ? "PARTIAL"
      : jobs.some(job => job.status === "FAILED") ? "FAILED" : "PENDING";
    return { status, totalLegs: jobs.length, settledLegs };
  }

  private async compensateCard(job: DeclineJob): Promise<{status: CompensationStatus; externalRef?: string}> {
    const intent = await this.prisma.paymentIntent.findUnique({ where: { id: job.sourceRef } });
    if (!intent || intent.status !== "SUCCEEDED" || !intent.gatewayIntentRef
      || intent.gateway !== this.payments.name()
      || intent.amountMinor < job.amountMinor || intent.currency !== job.currency
      || intent.providerId !== job.decisionEvent.providerId) throw new Error("INVALID_PAYMENT_SOURCE");
    const invoice = await this.prisma.invoice.findUnique({ where: { id: intent.invoiceId } });
    if (!invoice || invoice.appointmentId !== job.decisionEvent.appointmentId
      || invoice.currency !== job.currency || invoice.providerId !== intent.providerId) {
      throw new Error("PAYMENT_APPOINTMENT_MISMATCH");
    }
    const idempotencyKey = this.operationKey(job);
    let refund = await this.prisma.paymentRefund.findUnique({ where: { idempotencyKey } });
    if (refund && (refund.paymentIntentId !== intent.id || refund.amountMinor !== job.amountMinor
      || refund.currency !== job.currency)) throw new Error("REFUND_IDEMPOTENCY_CONFLICT");
    if (refund?.status === "SUCCEEDED" && refund.gatewayRefundRef) {
      const ledger = await this.prisma.providerLedgerEntry.findFirst({
        where: { refundId: refund.id, providerId: intent.providerId,
          invoiceId: intent.invoiceId, type: "REFUND" },
      });
      if (!ledger || ledger.amountMinor !== -refund.amountMinor
        || ledger.currency !== refund.currency || ledger.reference !== refund.gatewayRefundRef
        || invoice.amountRefundedMinor < refund.amountMinor) {
        throw new Error("REFUND_LEDGER_MISMATCH");
      }
      return { status: "SUCCEEDED", externalRef: refund.gatewayRefundRef };
    }
    const successful = await this.prisma.paymentRefund.findMany({
      where: { paymentIntentId: intent.id, status: "SUCCEEDED" }, select: { amountMinor: true },
    });
    const alreadyRefunded = successful.reduce((sum, item) => sum + item.amountMinor, 0);
    if (job.amountMinor > intent.amountMinor - alreadyRefunded) throw new Error("REFUND_EXCEEDS_CAPTURE");
    if (!refund) {
      try {
        refund = await this.prisma.paymentRefund.create({ data: {
          invoiceId: intent.invoiceId, paymentIntentId: intent.id, providerId: intent.providerId,
          amountMinor: job.amountMinor, currency: job.currency,
          reason: "PROFESSIONAL_DECLINED", idempotencyKey, status: "PENDING",
        } });
      } catch (error) {
        if ((error as {code?: string}).code !== "P2002") throw error;
        refund = await this.prisma.paymentRefund.findUnique({ where: { idempotencyKey } });
        if (!refund || refund.paymentIntentId !== intent.id || refund.amountMinor !== job.amountMinor) {
          throw new Error("REFUND_IDEMPOTENCY_CONFLICT");
        }
      }
    }
    const response = await this.payments.refund({
      idempotencyKey, paymentReference: intent.gatewayIntentRef,
      amountMinor: job.amountMinor, currency: job.currency, reason: "PROFESSIONAL_DECLINED",
    });
    if (response.status === "SUCCEEDED") {
      // This is BillingService's existing serializable invoice/refund/ledger
      // reconciliation, not an independent balance ledger.
      if (refund.status === "FAILED") await this.prisma.paymentRefund.update({
        where: { id: refund.id }, data: { status: "PENDING" },
      });
      const settled = await this.billing.settleSuccessfulRefund(refund.id, response.reference);
      if (settled.status !== "SUCCEEDED") throw new Error("REFUND_SETTLEMENT_NOT_CONFIRMED");
      return { status: "SUCCEEDED", externalRef: response.reference };
    }
    await this.prisma.paymentRefund.update({ where: { id: refund.id }, data: {
      status: response.status, gatewayRefundRef: response.reference,
    } });
    return { status: response.status, externalRef: response.reference };
  }

  private async compensateInsurance(job: DeclineJob): Promise<{status: CompensationStatus; externalRef?: string}> {
    const authorization = await this.prisma.priorAuthorization.findUnique({ where: { id: job.sourceRef } });
    if (!authorization || authorization.status !== "APPROVED" || !authorization.gatewayReference
      || authorization.gateway !== this.insurance.name()
      || authorization.approvedAmountMinor !== job.amountMinor
      || authorization.appointmentId !== job.decisionEvent.appointmentId
      || authorization.providerId !== job.decisionEvent.providerId) {
      throw new Error("INVALID_INSURANCE_AUTHORIZATION");
    }
    const invoice = await this.prisma.invoice.findUnique({
      where: { appointmentId: job.decisionEvent.appointmentId },
    });
    if (!invoice || invoice.currency !== job.currency || invoice.providerId !== authorization.providerId) {
      throw new Error("INSURANCE_APPOINTMENT_MISMATCH");
    }
    const response = await this.insurance.releasePriorAuthorization({
      idempotencyKey: this.operationKey(job), authorizationReference: authorization.gatewayReference,
      amountMinor: job.amountMinor, currency: job.currency,
    });
    return { status: response.status === "CANCELLED" ? "SUCCEEDED"
      : response.status === "PENDING" ? "PENDING" : "FAILED", externalRef: response.reference };
  }

  private async finishJob(jobId: string, status: CompensationStatus, externalRef: string | undefined,
    attemptCount: number): Promise<void> {
    const changed = await this.prisma.professionalDeclineCompensationJob.updateMany({
      where: { id: jobId, status: "PROCESSING", attemptCount },
      data: { status, leaseUntil: null, lastErrorCode: status === "FAILED" ? "PROVIDER_REJECTED" : null,
        ...(externalRef ? { externalRef } : {}) },
    });
    if (changed.count !== 1) throw new Error("COMPENSATION_CLAIM_LOST");
  }

  private operationKey(job: DeclineJob): string {
    const digest = createHash("sha256")
      .update(`${job.decisionEventId}:${job.sourceKind}:${job.sourceRef}`).digest("hex");
    return `profacc-${digest}`;
  }
}
