/** Pure patient/provider agenda projection. No authorization is performed here:
 * callers must supply already scope-filtered appointment rows.
 */
export type ProfessionalCompensationReadStatus = "PENDING" | "FAILED" | "PARTIAL" | "SUCCEEDED" | null;

export function summarizeProfessionalCompensation(jobs: readonly { status: string }[]): ProfessionalCompensationReadStatus {
  if (jobs.length === 0) return null;
  if (jobs.every((job) => job.status === "SUCCEEDED")) return "SUCCEEDED";
  if (jobs.some((job) => job.status === "SUCCEEDED")) return "PARTIAL";
  if (jobs.some((job) => job.status === "FAILED")) return "FAILED";
  return "PENDING";
}

export function presentProfessionalAppointment<T extends { id: string; professionalDecisionStatus: string | null }>(
  appointment: T,
  event: { actorAccountId: string; decidedAt: Date } | null,
  financialClearance: { cleared: boolean; reason: string },
  compensationJobs: readonly { status: string }[],
) {
  return {
    ...appointment,
    professionalDecisionStatus: appointment.professionalDecisionStatus,
    professionalDecidedAt: event?.decidedAt ?? null,
    professionalDecidedBy: event?.actorAccountId ?? null,
    financialClearance,
    compensationStatus: summarizeProfessionalCompensation(compensationJobs),
  };
}
