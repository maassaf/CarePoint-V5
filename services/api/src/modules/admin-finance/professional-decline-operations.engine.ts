/** Read-only finance triage; this code never triggers gateway operations. */
export type DeclineCompensationRow = {
  id: string;
  decisionEventId: string;
  decisionEvent: { appointmentId: string; providerId: string };
  sourceKind: string;
  sourceRef: string;
  status: "PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED";
  amountMinor: number;
  currency: string;
  externalRef: string | null;
  attemptCount: number;
  lastErrorCode: string | null;
  leaseUntil: Date | null;
  nextAttemptAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

type RollupStatus = "PENDING" | "SUCCEEDED" | "FAILED" | "PARTIAL";

export function summarizeDeclineCompensationJobs(jobs: DeclineCompensationRow[], now: Date) {
  const byDecision = new Map<string, DeclineCompensationRow[]>();
  for (const job of jobs) {
    const existing = byDecision.get(job.decisionEventId) ?? [];
    existing.push(job);
    byDecision.set(job.decisionEventId, existing);
  }

  const decisions = [...byDecision].map(([decisionEventId, rows]) => {
    // Every map bucket is created by pushing at least one job.
    const first = rows[0]!;
    const settled = rows.filter(row => row.status === "SUCCEEDED" && Boolean(row.externalRef));
    const unsettled = rows.filter(row => !settled.includes(row));
    const status: RollupStatus = unsettled.length === 0 ? "SUCCEEDED"
      : settled.length > 0 ? "PARTIAL"
      : unsettled.some(row => row.status === "FAILED" || row.status === "SUCCEEDED") ? "FAILED" : "PENDING";
    return {
      decisionEventId, appointmentId: first.decisionEvent.appointmentId,
      providerId: first.decisionEvent.providerId, status,
      currency: first.currency, totalLegs: rows.length, settledLegs: settled.length,
      totalAmountMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0),
      settledAmountMinor: settled.reduce((sum, row) => sum + row.amountMinor, 0),
    };
  });

  const aggregate = new Map(decisions.map(row => [row.decisionEventId, row.status]));
  const openLegs = jobs.filter(job => job.status !== "SUCCEEDED" || !job.externalRef).map(job => {
    const missingSuccessfulRef = job.status === "SUCCEEDED" && !job.externalRef;
    const expiredLease = job.status === "PROCESSING" && !!job.leaseUntil && job.leaseUntil <= now;
    const stalledPending = job.status === "PENDING" && now.getTime() - job.nextAttemptAt.getTime() >= 15 * 60_000;
    const nextAction = missingSuccessfulRef ? "VERIFY_SETTLEMENT_REFERENCE"
      : expiredLease ? "INVESTIGATE_EXPIRED_LEASE"
      : stalledPending ? "INVESTIGATE_STALLED_PENDING"
      : job.status === "FAILED" ? "RECONCILE_AND_RETRY" : "WAIT_FOR_WORKER";
    return {
      jobId: job.id, decisionEventId: job.decisionEventId,
      appointmentId: job.decisionEvent.appointmentId,
      providerId: job.decisionEvent.providerId,
      sourceKind: job.sourceKind, sourceRef: job.sourceRef,
      amountMinor: job.amountMinor, currency: job.currency,
      status: job.status, aggregateStatus: aggregate.get(job.decisionEventId),
      attemptCount: job.attemptCount, lastErrorCode: job.lastErrorCode,
      gatewayReferenceRecorded: Boolean(job.externalRef),
      leaseUntil: job.leaseUntil?.toISOString() ?? null,
      nextAttemptAt: job.nextAttemptAt.toISOString(),
      updatedAt: job.updatedAt.toISOString(), nextAction,
      requiresReview: nextAction !== "WAIT_FOR_WORKER" || aggregate.get(job.decisionEventId) === "PARTIAL",
    };
  });
  return { decisions, openLegs };
}
