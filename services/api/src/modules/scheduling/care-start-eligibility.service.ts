import { ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { ProfessionalDecisionReadService } from "./professional-decision-read.service";
import { evaluateCareStart, type CareStartAction, type CareStartDecision } from "./care-start-eligibility.policy";

type StartAppointment = {
  id: string; patientId: string; providerId: string; serviceId: string;
  status: string; modality: string; professionalDecisionStatus: string | null;
  startsAt: Date; endsAt: Date;
};

/** Read-only authoritative evaluator. This is not connected to issuance or
 * workflow endpoints yet: Tasks 6–7 must call it at the server-side boundary,
 * after authenticating and authorizing the requesting participant.
 */
@Injectable()
export class CareStartEligibilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly decisionReads: ProfessionalDecisionReadService,
  ) {}

  async evaluate(appointmentId: string, action: CareStartAction): Promise<CareStartDecision> {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true, patientId: true, providerId: true, serviceId: true,
        modality: true, status: true, professionalDecisionStatus: true,
        startsAt: true, endsAt: true,
      },
    });
    if (!appointment) throw new NotFoundException("APPOINTMENT_NOT_FOUND");
    const [read] = await this.present([appointment]);
    if (!read) throw new ServiceUnavailableException("CARE_START_READBACK_UNAVAILABLE");
    if (action !== this.actionForModality(read.modality)) {
      return evaluateCareStart({
        action, appointment: read, financialClearance: read.financialClearance,
        modalityRequirements: { satisfied: false, reason: "MODALITY_MISMATCH" },
        enforceProfessionalAcceptance: this.isAcceptanceEnabledForV4(),
      });
    }
    return { appointmentId: read.id, allowed: read.canStartCare, reason: read.careStartReason };
  }

  /** Enrich rows only after an owning patient/provider query has scope-filtered
   * them. One finance batch and one telehealth-session batch per list; no N+1.
   */
  async present<T extends StartAppointment>(rows: T[]) {
    if (!rows.length) return [];
    const financialRows = await this.decisionReads.present(rows);
    const videoIds = rows.filter(row => row.modality === "TELEMEDICINE").map(row => row.id);
    const sessions = videoIds.length ? await this.prisma.telehealthSession.findMany({
      where: { appointmentId: { in: videoIds } },
      select: { appointmentId: true, status: true, consentId: true,
        patientReadyAt: true, providerReadyAt: true },
    }) : [];
    const visitIds = rows.filter(row => row.modality !== "TELEMEDICINE").map(row => row.id);
    const visitContexts = visitIds.length ? await this.prisma.appointmentVisitContext.findMany({
      where: { appointmentId: { in: visitIds } },
      select: { appointmentId: true, modality: true, addressValidatedAt: true,
        contactConfirmedAt: true, latitude: true, longitude: true },
    }) : [];
    const sessionsByAppointment = new Map(sessions.map(session => [session.appointmentId, session]));
    const contextByAppointment = new Map(visitContexts.map(context => [context.appointmentId, context]));
    const now = Date.now();
    const enforceProfessionalAcceptance = this.isAcceptanceEnabledForV4();
    return financialRows.map(row => {
      const action = this.actionForModality(row.modality);
      const session = sessionsByAppointment.get(row.id) ?? null;
      const context = contextByAppointment.get(row.id) ?? null;
      const verdict = evaluateCareStart({
        action, appointment: row, financialClearance: row.financialClearance,
        modalityRequirements: this.modalityRequirements(row, action, session, context, now),
        enforceProfessionalAcceptance,
      });
      return { ...row, canStartCare: verdict.allowed, careStartReason: verdict.reason };
    });
  }

  async assertCanStartCare(appointmentId: string, action: CareStartAction): Promise<CareStartDecision> {
    const verdict = await this.evaluate(appointmentId, action);
    if (!verdict.allowed) throw new ConflictException(verdict.reason);
    return verdict;
  }

  private isAcceptanceEnabledForV4(): boolean {
    return process.env.CAREPOINT_DEPLOYMENT_TARGET?.toLowerCase() === "v4"
      && process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED === "true";
  }

  private actionForModality(modality: string): CareStartAction {
    if (modality === "TELEMEDICINE") return "VIDEO_JOIN";
    if (modality === "HOME_VISIT") return "HOME_ARRIVAL";
    return "CLINIC_START";
  }

  private modalityRequirements(
    appointment: StartAppointment, action: CareStartAction,
    session: { status: string; consentId: string | null;
      patientReadyAt: Date | null; providerReadyAt: Date | null } | null,
    context: { modality: string; addressValidatedAt: Date | null;
      contactConfirmedAt: Date | null; latitude: unknown; longitude: unknown } | null,
    now: number,
  ) {
    if (action === "CLINIC_START") {
      if (appointment.modality !== "CLINIC") {
        return { satisfied: false, reason: "MODALITY_MISMATCH" };
      }
      // No new clinic-start endpoint exists in V3 or in V4 before rollout.
      if (!this.isAcceptanceEnabledForV4()) {
        return { satisfied: false, reason: "MODALITY_GATE_NOT_CONNECTED" };
      }
      if (now < appointment.startsAt.getTime() - 60 * 60_000) {
        return { satisfied: false, reason: "CLINIC_WINDOW_NOT_OPEN" };
      }
      if (now > appointment.endsAt.getTime() + 60 * 60_000) {
        return { satisfied: false, reason: "CLINIC_WINDOW_CLOSED" };
      }
      return { satisfied: true, reason: "READY" };
    }
    if (action === "HOME_ARRIVAL") {
      if (appointment.modality !== "HOME_VISIT") {
        return { satisfied: false, reason: "MODALITY_MISMATCH" };
      }
      if (now < appointment.startsAt.getTime() - 60 * 60_000) {
        return { satisfied: false, reason: "HOME_WINDOW_NOT_OPEN" };
      }
      if (now > appointment.endsAt.getTime() + 60 * 60_000) {
        return { satisfied: false, reason: "HOME_WINDOW_CLOSED" };
      }
      if (context?.modality !== "HOME_VISIT" || !context.addressValidatedAt
          || !context.contactConfirmedAt || context.latitude == null || context.longitude == null) {
        return { satisfied: false, reason: "VISIT_CONTEXT_UNVERIFIED" };
      }
      return { satisfied: true, reason: "READY" };
    }
    if (action !== "VIDEO_JOIN") {
      return { satisfied: false, reason: "MODALITY_GATE_NOT_CONNECTED" };
    }
    if (appointment.modality !== "TELEMEDICINE") {
      return { satisfied: false, reason: "MODALITY_MISMATCH" };
    }

    if (now < appointment.startsAt.getTime() - 15 * 60_000) {
      return { satisfied: false, reason: "WINDOW_NOT_OPEN" };
    }
    if (now > appointment.endsAt.getTime() + 60 * 60_000) {
      return { satisfied: false, reason: "WINDOW_CLOSED" };
    }
    if (!session) return { satisfied: false, reason: "TELEHEALTH_SESSION_NOT_READY" };
    if (session.status === "CANCELLED" || session.status === "ENDED") {
      return { satisfied: false, reason: "SESSION_NOT_ACTIVE" };
    }
    if (!session.consentId) return { satisfied: false, reason: "CONSENT_REQUIRED" };
    if (!session.patientReadyAt || !session.providerReadyAt) {
      return { satisfied: false, reason: "READINESS_REQUIRED" };
    }
    return { satisfied: true, reason: "READY" };
  }
}
