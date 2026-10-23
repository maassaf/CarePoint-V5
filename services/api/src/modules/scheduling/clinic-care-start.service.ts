import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { AuthPrincipal } from "@carepoint/identity";
import { DatabaseAuditService } from "../../infrastructure/audit/audit.service";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { ProviderCategoryCapabilityService } from "../providers/provider-category-capability.service";
import { CareStartEligibilityService } from "./care-start-eligibility.service";
import { runSerializableDecisionWithRetry } from "./professional-decision.transaction";

/** Explicit clinical attestation by the assigned professional. This endpoint
 * is not a patient-self-check-in or a transport/provider dispatch operation.
 * It is V4-only until its authenticated clinical UAT has been certified.
 */
@Injectable()
export class ClinicCareStartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: DatabaseAuditService,
    private readonly capabilities: ProviderCategoryCapabilityService,
    private readonly careStart: CareStartEligibilityService,
  ) {}

  async start(principal: AuthPrincipal, appointmentId: string, body: unknown) {
    if (process.env.CAREPOINT_DEPLOYMENT_TARGET?.toLowerCase() !== "v4" ||
        process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED !== "true") {
      throw new ConflictException("CLINIC_START_NOT_ENABLED");
    }
    if (!principal?.accountId || !["DOCTOR", "OTHER_PROVIDER"].includes(principal.role)) {
      throw new ForbiddenException("An assigned healthcare professional is required.");
    }
    if (typeof appointmentId !== "string" || !/^[A-Za-z0-9_.:-]{1,180}$/.test(appointmentId)) {
      throw new BadRequestException("appointmentId is invalid.");
    }
    const input = (body ?? {}) as { attendanceConfirmed?: unknown; idempotencyKey?: unknown };
    if (input.attendanceConfirmed !== true) {
      throw new BadRequestException("Patient presence must be explicitly confirmed by the clinician.");
    }
    const key = input.idempotencyKey;
    if (typeof key !== "string" || !/^[A-Za-z0-9_.:-]{8,180}$/.test(key)) {
      throw new BadRequestException("idempotencyKey is invalid.");
    }
    await this.capabilities.assertAvailabilityModality(principal, "CLINIC");
    const scopedKey = `clinic-start:${principal.accountId}:${key}`;
    return runSerializableDecisionWithRetry(() => this.prisma.$transaction(async tx => {
      // Preserve lock ordering with the professional-decision transaction.
      await this.audit.reserveIntegrityChainForSerializableTransaction(tx);
      await tx.$queryRaw(Prisma.sql`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`);
      const appointment = await tx.appointment.findUnique({
        where: { id: appointmentId },
        include: { service: { select: { providerId: true } } },
      });
      if (!appointment) throw new NotFoundException("Appointment not found.");
      const provider = await tx.provider.findUnique({ where: { userId: principal.accountId } });
      if (!provider || provider.id !== appointment.providerId || provider.status !== "ACTIVE" ||
          (principal.role === "DOCTOR" && provider.class !== "DOCTOR") ||
          (principal.role === "OTHER_PROVIDER" && provider.class !== "OTHER_PROVIDER") ||
          appointment.service.providerId !== provider.id) {
        throw new ForbiddenException("Only the active assigned professional may start clinic care.");
      }
      if (appointment.modality !== "CLINIC" || appointment.status !== "CONFIRMED") {
        throw new ConflictException("CLINIC_APPOINTMENT_NOT_CONFIRMED");
      }

      const existingKey = await tx.providerWorkflowEvent.findUnique({
        where: { idempotencyKey: scopedKey },
      });
      if (existingKey) {
        if (existingKey.contextType !== "APPOINTMENT" || existingKey.contextId !== appointmentId ||
            existingKey.eventType !== "CLINIC_STARTED" || existingKey.providerId !== provider.id) {
          throw new ConflictException("CLINIC_IDEMPOTENCY_KEY_CONFLICT");
        }
        return this.present(appointmentId, provider.id, existingKey, true);
      }
      const started = await tx.providerWorkflowEvent.findFirst({
        where: { contextType: "APPOINTMENT", contextId: appointmentId, eventType: "CLINIC_STARTED" },
      });
      if (started) throw new ConflictException("CLINIC_CARE_ALREADY_STARTED");
      // Separate Prisma read connection is deliberate: the appointment row
      // cannot change between this eligibility check and the event write.
      await this.careStart.assertCanStartCare(appointmentId, "CLINIC_START");
      const event = await tx.providerWorkflowEvent.create({
        data: {
          providerId: provider.id, patientId: appointment.patientId,
          contextType: "APPOINTMENT", contextId: appointmentId,
          eventType: "CLINIC_STARTED", actorId: principal.accountId,
          idempotencyKey: scopedKey,
          evidence: { patientPresenceAttested: true, appointmentStatus: appointment.status },
        },
      });
      await this.audit.writeClinicalInTransaction(tx, {
        actorId: principal.accountId, action: "CLINIC_CARE_STARTED",
        objectType: "PROVIDER_WORKFLOW_EVENT", objectId: event.id,
        purpose: "TREATMENT", result: "SUCCESS",
        metadata: { providerId: provider.id, appointmentId, patientId: appointment.patientId,
          eventType: "CLINIC_STARTED", patientPresenceAttested: true },
      });
      return this.present(appointmentId, provider.id, event, false);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }));
  }

  private present(
    appointmentId: string, providerId: string,
    event: { id: string; eventType: string; occurredAt: Date }, replayed: boolean,
  ) {
    return { appointmentId, providerId, replayed,
      workflowEvent: { id: event.id, eventType: event.eventType, occurredAt: event.occurredAt } };
  }
}
