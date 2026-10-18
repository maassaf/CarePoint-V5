import type { Prisma } from "@prisma/client";
import { decideScheduledCareFinancialClearance } from "../telehealth/telehealth-financial-clearance.engine";

/**
 * Financial confirmation is an atomic, idempotent transition.
 *
 * The clearance engine normally requires CONFIRMED because it authorizes a
 * clinical start. Here we ask whether the same independent financial evidence
 * WOULD clear after confirmation, then update REQUESTED -> CONFIRMED in the
 * SAME transaction. A financial callback can never change CANCELLED/COMPLETED.
 */
export async function confirmRequestedAppointmentIfCleared(
  tx: Prisma.TransactionClient,
  appointmentId: string,
): Promise<{ changed: boolean; reason: string }> {
  const appointment = await tx.appointment.findUnique({
    where: { id: appointmentId },
    select: {
      id: true, patientId: true, providerId: true, serviceId: true,
      modality: true, status: true,
    },
  });
  if (!appointment || appointment.status !== "REQUESTED") {
    return { changed: false, reason: appointment?.status ?? "NOT_FOUND" };
  }
  const [invoice, snapshot] = await Promise.all([
    tx.invoice.findUnique({ where: { appointmentId } }),
    tx.pricingSnapshot.findUnique({ where: { appointmentId } }),
  ]);
  const [receipts, eligibility, pendingRefundCount] = await Promise.all([
    invoice ? tx.paymentReceipt.findMany({
      where: { invoiceId: invoice.id },
      select: { invoiceId: true, patientId: true, providerId: true, amountMinor: true, currency: true },
    }) : Promise.resolve([]),
    invoice?.insurerResponsibilityMinor ? tx.insuranceEligibilityCheck.findFirst({
      where: { appointmentId },
      orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
    }) : Promise.resolve(null),
    invoice ? tx.paymentRefund.count({
      where: { invoiceId: invoice.id, status: "PENDING" },
    }) : Promise.resolve(0),
  ]);
  const [coverage, authorization] = eligibility ? await Promise.all([
    tx.insuranceCoverage.findUnique({ where: { id: eligibility.coverageId } }),
    tx.priorAuthorization.findFirst({
      where: { appointmentId, coverageId: eligibility.coverageId },
      orderBy: { createdAt: "desc" },
    }),
  ]) : [null, null] as const;

  const decision = decideScheduledCareFinancialClearance({
    appointment: { ...appointment, status: "CONFIRMED" },
    snapshot, invoice, receipts, pendingRefundCount,
    coverage, eligibility, authorization, now: new Date(),
  });
  if (!decision.cleared) return { changed: false, reason: decision.reason };

  const result = await tx.appointment.updateMany({
    where: { id: appointmentId, status: "REQUESTED" },
    data: { status: "CONFIRMED" },
  });
  return {
    changed: result.count === 1,
    reason: result.count === 1 ? "FINANCIAL_CLEARANCE_CONFIRMED" : "ALREADY_TRANSITIONED",
  };
}
