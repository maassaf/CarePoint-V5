/**
 * Read-only reconciliation triage of local refund facts.
 * Never infer that the PSP has paid, nor authorize a second refund.
 */
export type RefundTriageInput = {
  createdAt: Date;
  updatedAt: Date;
  gatewayRefundRef: string | null;
  invoiceStatus: string | null;
  ledgerCount: number;
};

export type RefundTriageCode =
  | "PSP_REFERENCE_MISSING"
  | "REFUND_LEDGER_WHILE_PENDING"
  | "INVOICE_REFUNDED_WHILE_PENDING"
  | "INVOICE_NOT_FOUND"
  | "PENDING_OVER_30_MINUTES";

export function classifyPendingRefund(
  row: RefundTriageInput,
  now: Date,
): { requiresReview: boolean; flags: RefundTriageCode[]; nextAction: "VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT" } {
  const flags: RefundTriageCode[] = [];
  if (!row.gatewayRefundRef) flags.push("PSP_REFERENCE_MISSING");
  if (row.ledgerCount > 0) flags.push("REFUND_LEDGER_WHILE_PENDING");
  if (row.invoiceStatus === null) flags.push("INVOICE_NOT_FOUND");
  if (row.invoiceStatus === "REFUNDED") flags.push("INVOICE_REFUNDED_WHILE_PENDING");
  if (now.getTime() - row.createdAt.getTime() > 30 * 60_000) {
    flags.push("PENDING_OVER_30_MINUTES");
  }
  return {
    requiresReview: flags.length > 0,
    flags,
    // No PSP refund-state retrieval contract exists yet; settle only
    // after independent provider status verification in a future flow.
    nextAction: "VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT",
  };
}
