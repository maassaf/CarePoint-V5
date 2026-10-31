import { Prisma, type PaymentRefund } from "@prisma/client";
import type { PrismaService } from "../../infrastructure/prisma/prisma.module";

export type CapturedRefundReservationRequest = {
  paymentIntentId: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  reason?: string;
  /** Retry a stale, pending, same-key PSP request only for a known idempotent gateway. */
  allowPendingReplay?: boolean;
  /** Operator refunds remain terminal FAILED; decline compensation may explicitly retry FAILED. */
  replayFailed?: boolean;
};

export type CapturedRefundReservation = {
  refund: PaymentRefund;
  createdOrReopened: boolean;
};

/**
 * Reserve captured payment capacity in PostgreSQL BEFORE the PSP request.
 * Every refund issuer (operator and professional decline) must use this
 * operation; distinct idempotency keys then compete for the SAME capacity.
 *
 * PENDING remains reserved across crashes/timeouts. A definitively FAILED
 * refund can be retried only after re-acquiring capacity. Never perform PSP
 * calls inside this transaction: the commit is the authorization to call.
 */
export async function reserveCapturedRefund(
  prisma: Pick<PrismaService, "$transaction">,
  request: CapturedRefundReservationRequest,
): Promise<CapturedRefundReservation> {
  if (!Number.isSafeInteger(request.amountMinor) || request.amountMinor <= 0) {
    throw new Error("REFUND_INVALID_AMOUNT");
  }
  if (!request.idempotencyKey || request.idempotencyKey.length > 128) {
    throw new Error("REFUND_INVALID_IDEMPOTENCY_KEY");
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        // Serialize every issuer on the underlying captured source. PostgreSQL
        // may abort one SERIALIZABLE contender; the outer loop retries its
        // WHOLE reservation against the winner's committed PENDING row.
        await tx.$queryRaw`SELECT "id" FROM "PaymentIntent" WHERE "id" = ${request.paymentIntentId} FOR UPDATE`;
        const intent = await tx.paymentIntent.findUnique({
          where: { id: request.paymentIntentId },
        });
        if (!intent || intent.status !== "SUCCEEDED" || !intent.gatewayIntentRef) {
          throw new Error("INVALID_PAYMENT_SOURCE");
        }
        if (intent.currency !== request.currency) throw new Error("REFUND_CURRENCY_MISMATCH");

        const existing = await tx.paymentRefund.findUnique({
          where: { idempotencyKey: request.idempotencyKey },
        });
        if (existing && (existing.paymentIntentId !== intent.id
          || existing.amountMinor !== request.amountMinor
          || existing.currency !== request.currency)) {
          throw new Error("REFUND_IDEMPOTENCY_CONFLICT");
        }
        if (existing?.status === "PENDING" && request.allowPendingReplay &&
          existing.updatedAt instanceof Date &&
          Date.now() - existing.updatedAt.getTime() >= 60_000) {
          // The shared intent lock serializes distinct keys; updatedAt claims
          // exactly one aged same-key replay, retaining the original PSP payload.
          const claimedAt = new Date();
          const claimed = await tx.paymentRefund.updateMany({
            where: { id: existing.id, status: "PENDING", updatedAt: existing.updatedAt },
            data: { updatedAt: claimedAt },
          });
          if (claimed.count !== 1) throw new Error("REFUND_RESERVATION_CONFLICT");
          const refund = await tx.paymentRefund.findUniqueOrThrow({ where: { id: existing.id } });
          return { refund, createdOrReopened: true };
        }
        if (existing && (existing.status !== "FAILED" || request.replayFailed === false)) {
          return { refund: existing, createdOrReopened: false };
        }

        // FAILED is excluded because the PSP has definitively rejected it.
        // PENDING includes network-unknown attempts and reserves their full
        // value until reconciled; SUCCEEDED is already money returned.
        const reserved = await tx.paymentRefund.aggregate({
          where: { paymentIntentId: intent.id, status: { in: ["PENDING", "SUCCEEDED"] } },
          _sum: { amountMinor: true },
        });
        const committedMinor = reserved._sum.amountMinor ?? 0;
        if (request.amountMinor > intent.amountMinor - committedMinor) {
          throw new Error("REFUND_EXCEEDS_CAPTURE");
        }

        if (existing) {
          const reopened = await tx.paymentRefund.updateMany({
            where: { id: existing.id, status: "FAILED" },
            data: { status: "PENDING" },
          });
          if (reopened.count !== 1) throw new Error("REFUND_RESERVATION_CONFLICT");
          const refund = await tx.paymentRefund.findUniqueOrThrow({ where: { id: existing.id } });
          return { refund, createdOrReopened: true };
        }
        const refund = await tx.paymentRefund.create({
          data: {
            invoiceId: intent.invoiceId,
            paymentIntentId: intent.id,
            providerId: intent.providerId,
            amountMinor: request.amountMinor,
            currency: intent.currency,
            ...(request.reason ? { reason: request.reason } : {}),
            idempotencyKey: request.idempotencyKey,
            status: "PENDING",
          },
        });
        return { refund, createdOrReopened: true };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      const retryable = (error as { code?: string })?.code;
      if ((retryable === "P2034" || retryable === "P2002") && attempt < 4) continue;
      throw error;
    }
  }
  throw new Error("REFUND_RESERVATION_RETRY_EXHAUSTED");
}
