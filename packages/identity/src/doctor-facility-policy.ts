/**
 * Pure facility-boundary prerequisites; intentionally NOT connected to API
 * routes until V4 has authoritative doctor and clinical-resource facility IDs.
 * A positive decision is not sufficient clinical authorization: RBAC, patient
 * relationship/consent and resource capabilities must still be checked.
 */
export interface DoctorFacilityBoundaryInput {
  role: string;
  providerActive: boolean;
  /** Resolve from DoctorProfile.facilityId in the trusted database, never JWT/header. */
  doctorFacilityId?: string | null;
  /** Server-verified Facility.status === ACTIVE; no client-provided boolean. */
  doctorFacilityActive: boolean;
  /** Immutable owner of the appointment/clinical resource, not a location ID. */
  resourceFacilityId?: string | null;
  /** Server-verified resource owner Facility.status === ACTIVE. */
  resourceFacilityActive: boolean;
}

export type DoctorFacilityBoundaryDecision =
  | { allowed: true; scope: "SAME_FACILITY" }
  | {
    allowed: false;
    reason:
      | "ROLE_NOT_DOCTOR"
      | "DOCTOR_INACTIVE"
      | "DOCTOR_FACILITY_UNASSIGNED"
      | "DOCTOR_FACILITY_INACTIVE"
      | "RESOURCE_FACILITY_UNASSIGNED"
      | "RESOURCE_FACILITY_INACTIVE"
      | "FACILITY_MISMATCH";
  };

export interface DoctorFacilityTransferInput {
  /** Asserted only by a trusted global clinical governance service. */
  actorHasTransferAuthority: boolean;
  currentFacilityId?: string | null;
  targetFacilityId?: string | null;
  targetFacilityActive: boolean;
  /** True only after old-facility future encounters have been reconciled. */
  futureAppointmentsReconciled: boolean;
}

export type DoctorFacilityTransferDecision =
  | { allowed: true; effect: "ACTIVE_ASSIGNMENT_ONLY" }
  | {
    allowed: false;
    reason:
      | "TRANSFER_AUTHORITY_REQUIRED"
      | "CURRENT_FACILITY_UNASSIGNED"
      | "TARGET_FACILITY_UNASSIGNED"
      | "SAME_FACILITY"
      | "TARGET_FACILITY_INACTIVE"
      | "FUTURE_APPOINTMENTS_UNRECONCILED";
  };

// FACILITY_POLICY_RUNTIME_BEGIN
export function decideDoctorFacilityBoundary(input: DoctorFacilityBoundaryInput): DoctorFacilityBoundaryDecision {
  if (input.role !== "DOCTOR") return { allowed: false, reason: "ROLE_NOT_DOCTOR" };
  if (input.providerActive !== true) return { allowed: false, reason: "DOCTOR_INACTIVE" };
  if (typeof input.doctorFacilityId !== "string" || input.doctorFacilityId.trim().length === 0) {
    return { allowed: false, reason: "DOCTOR_FACILITY_UNASSIGNED" };
  }
  if (input.doctorFacilityActive !== true) {
    return { allowed: false, reason: "DOCTOR_FACILITY_INACTIVE" };
  }
  if (typeof input.resourceFacilityId !== "string" || input.resourceFacilityId.trim().length === 0) {
    return { allowed: false, reason: "RESOURCE_FACILITY_UNASSIGNED" };
  }
  if (input.resourceFacilityActive !== true) {
    return { allowed: false, reason: "RESOURCE_FACILITY_INACTIVE" };
  }
  if (input.doctorFacilityId !== input.resourceFacilityId) {
    return { allowed: false, reason: "FACILITY_MISMATCH" };
  }
  return { allowed: true, scope: "SAME_FACILITY" };
}

/**
 * This validates only transfer preconditions. It must never perform the
 * transfer, rewrite historic clinical owners or revive old sessions.
 */
export function decideDoctorFacilityTransfer(input: DoctorFacilityTransferInput): DoctorFacilityTransferDecision {
  if (input.actorHasTransferAuthority !== true) {
    return { allowed: false, reason: "TRANSFER_AUTHORITY_REQUIRED" };
  }
  if (typeof input.currentFacilityId !== "string" || input.currentFacilityId.trim().length === 0) {
    return { allowed: false, reason: "CURRENT_FACILITY_UNASSIGNED" };
  }
  if (typeof input.targetFacilityId !== "string" || input.targetFacilityId.trim().length === 0) {
    return { allowed: false, reason: "TARGET_FACILITY_UNASSIGNED" };
  }
  if (input.currentFacilityId === input.targetFacilityId) {
    return { allowed: false, reason: "SAME_FACILITY" };
  }
  if (input.targetFacilityActive !== true) {
    return { allowed: false, reason: "TARGET_FACILITY_INACTIVE" };
  }
  if (input.futureAppointmentsReconciled !== true) {
    return { allowed: false, reason: "FUTURE_APPOINTMENTS_UNRECONCILED" };
  }
  return { allowed: true, effect: "ACTIVE_ASSIGNMENT_ONLY" };
}
// FACILITY_POLICY_RUNTIME_END
