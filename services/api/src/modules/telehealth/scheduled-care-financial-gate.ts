import { ConflictException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { decideScheduledCareFinancialClearance } from "./telehealth-financial-clearance.engine";

/** Controlled rollout: only active after explicit per-environment opt-in. */
export function scheduledCareFinancialGateEnabled(): boolean {
  return process.env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED?.trim().toLowerCase() === "true";
}

type ScheduledAppointment = {
  id: string;
  patientId: string;
  providerId: string;
  serviceId: string;
  modality: string;
  status: string;
};

/** Evaluate billing evidence within the caller's appointment-locking transaction. */
export async function assertScheduledCareFinancialClearance(
  tx: Prisma.TransactionClient,
  appointment: ScheduledAppointment,
): Promise<void> {
  if (!scheduledCareFinancialGateEnabled()) return;
  if (!["CLINIC", "HOME_VISIT"].includes(appointment.modality)) {
    throw new ConflictException("Scheduled financial gate cannot authorize this modality.");
  }

  const [invoice, snapshot] = await Promise.all([
    tx.invoice.findUnique({ where: { appointmentId: appointment.id } }),
    tx.pricingSnapshot.findUnique({ where: { appointmentId: appointment.id } }),
  ]);
  const [receipts, eligibility, pendingRefundCount] = await Promise.all([
    invoice
      ? tx.paymentReceipt.findMany({
          where: { invoiceId: invoice.id },
          select: { invoiceId: true, patientId: true, providerId: true, amountMinor: true, currency: true },
        })
      : Promise.resolve([]),
    invoice?.insurerResponsibilityMinor
      ? tx.insuranceEligibilityCheck.findFirst({
          where: { appointmentId: appointment.id },
          orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
        })
      : Promise.resolve(null),
    invoice
      ? tx.paymentRefund.count({ where: { invoiceId: invoice.id, status: "PENDING" } })
      : Promise.resolve(0),
  ]);
  const [coverage, authorization] = eligibility
    ? await Promise.all([
        tx.insuranceCoverage.findUnique({ where: { id: eligibility.coverageId } }),
        tx.priorAuthorization.findFirst({
          where: { appointmentId: appointment.id, coverageId: eligibility.coverageId },
          orderBy: { createdAt: "desc" },
        }),
      ])
    : [null, null] as const;

  const decision = decideScheduledCareFinancialClearance({
    appointment,
    snapshot,
    invoice,
    receipts,
    pendingRefundCount,
    eligibility,
    coverage,
    authorization,
    now: new Date(),
  });
  if (!decision.cleared) {
    // Codes are non-PII and permit an actionable patient finance prompt.
    throw new ConflictException("Financial clearance required before scheduled care: " + decision.reason);
  }
}
