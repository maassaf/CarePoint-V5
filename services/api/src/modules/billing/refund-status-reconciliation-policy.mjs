/**
 * Provider-neutral guard for refund-status data that has NOT been authenticated
 * against a documented PSP contract. This is a decision, not a persistence write.
 * persistedLocalStatus MUST come from an authorized, trusted persisted
 * PaymentRefund record, NEVER from PSP metadata or client input. This helper
 * cannot itself prove database provenance.
 *
 * In particular, a string such as "SUCCEEDED" or "FAILED" (even accompanied by
 * claimed "verified"/"signed" flags) cannot be promoted to financial evidence.
 * reservationDirective is advice, NOT evidence that capacity was durably
 * reserved. No provider-specific lookup, verifier, or settlement exists here.
 *
 * @param {{persistedLocalStatus?: unknown, metadata?: unknown}} [input]
 * @returns {{transition: "NONE", effectiveStatus: "PENDING"|"SUCCEEDED"|"FAILED", reservationDirective: "DO_NOT_RELEASE"|"NO_CHANGE", escalation: "NONE"|"VERIFY_PROVIDER"|"MANUAL_REVIEW"}}
 */
export function decideUnverifiedRefundStatus(input = {}) {
  const review = () => ({
    transition: "NONE",
    effectiveStatus: "PENDING",
    reservationDirective: "DO_NOT_RELEASE",
    escalation: "MANUAL_REVIEW",
  });
  if (!input || typeof input !== "object" || Array.isArray(input)) return review();

  let keys;
  let persistedDescriptor;
  try {
    keys = Reflect.ownKeys(input);
    persistedDescriptor = Object.getOwnPropertyDescriptor(input, "persistedLocalStatus");
  } catch {
    return review();
  }
  // Reject accidental composition of provider metadata into the trusted
  // record slot, and refuse getters/inherited values for persisted status.
  if (!persistedDescriptor || !Object.hasOwn(persistedDescriptor, "value") ||
      keys.some((key) => key !== "persistedLocalStatus" && key !== "metadata")) return review();

  const persistedLocalStatus = persistedDescriptor.value;
  if (persistedLocalStatus === "SUCCEEDED" || persistedLocalStatus === "FAILED") {
    return {
      transition: "NONE",
      effectiveStatus: persistedLocalStatus,
      reservationDirective: "NO_CHANGE",
      escalation: "NONE",
    };
  }

  if (persistedLocalStatus !== "PENDING") return review();
  return {
    transition: "NONE",
    effectiveStatus: "PENDING",
    reservationDirective: "DO_NOT_RELEASE",
    escalation: "VERIFY_PROVIDER",
  };
}
