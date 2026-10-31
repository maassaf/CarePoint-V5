import { Injectable, type OnModuleInit, type OnModuleDestroy } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { DatabaseAuditService } from "../../infrastructure/audit/audit.service";
import { provisionalExpiryConfiguration } from "./provisional-booking-expiry.policy";

/**
 * Cautious provisional-booking reaper for #40. Disabled unless an operator
 * explicitly configures all settings. Insurance adjudication, partial payment,
 * pending/succeeded PSP intents and existing receipts ALWAYS prevent expiry.
 * No gateway calls or refunds are attempted by this worker.
 */
@Injectable()
export class ProvisionalBookingExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly config = provisionalExpiryConfiguration();
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly audit: DatabaseAuditService) {}

  onModuleInit(): void {
    if (!this.config.enabled) return;
    this.timer = setInterval(() => void this.runOnce(), this.config.pollMs);
    this.timer.unref?.();
    void this.runOnce();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(now = new Date()): Promise<{ scanned: number; expired: number; skipped: number; failed: number }> {
    const result = { scanned: 0, expired: 0, skipped: 0, failed: 0 };
    if (!this.config.enabled || this.running) return result;
    this.running = true;
    try {
      const cutoff = new Date(now.getTime() - this.config.ttlMinutes * 60_000);
      const candidates = await this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT a.id FROM "Appointment" a
        JOIN "Invoice" i ON i."appointmentId"=a.id
        WHERE a.status='REQUESTED'
          AND a."createdAt" <= ${cutoff}
          AND i.status='OPEN' AND i."amountPaidMinor"=0 AND i."insurerResponsibilityMinor"=0
          AND i."patientResponsibilityMinor">0
          AND NOT EXISTS (SELECT 1 FROM "PaymentIntent" p
                          WHERE p."invoiceId"=i.id AND p.status IN ('PROCESSING','SUCCEEDED'))
          AND NOT EXISTS (SELECT 1 FROM "PaymentReceipt" r WHERE r."invoiceId"=i.id)
          AND NOT EXISTS (SELECT 1 FROM "InsuranceEligibilityCheck" e WHERE e."appointmentId"=a.id)
          AND NOT EXISTS (SELECT 1 FROM "PriorAuthorization" u WHERE u."appointmentId"=a.id)
        ORDER BY a."createdAt" ASC, a.id ASC
        LIMIT ${this.config.batchSize}
      `);
      result.scanned = candidates.length;
      for (const candidate of candidates) {
        try {
          if (await this.expireOne(candidate.id, now)) result.expired += 1;
          else result.skipped += 1;
        } catch {
          result.failed += 1;
        }
      }
      return result;
    } finally {
      this.running = false;
    }
  }

  async expireOne(appointmentId: string, now = new Date()): Promise<boolean> {
    if (!this.config.enabled) return false;
    const cutoff = new Date(now.getTime() - this.config.ttlMinutes * 60_000);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          await this.audit.reserveIntegrityChainForSerializableTransaction(tx);
          await tx.$queryRaw(Prisma.sql`SELECT id FROM "Appointment" WHERE id=${appointmentId} FOR UPDATE`);
          const appt = await tx.appointment.findUnique({ where: { id: appointmentId } });
          if (!appt || appt.status !== "REQUESTED" || appt.createdAt > cutoff) return false;
          const invoice = await tx.invoice.findUnique({ where: { appointmentId } });
          if (!invoice || invoice.status !== "OPEN" ||
              invoice.amountPaidMinor !== 0 ||
              invoice.insurerResponsibilityMinor !== 0 ||
              invoice.patientResponsibilityMinor <= 0) return false;
          const [activeIntentCount, receiptCount, eligibilityCount, authorizationCount] = await Promise.all([
            tx.paymentIntent.count({ where: { invoiceId: invoice.id, status: { in: ["PROCESSING", "SUCCEEDED"] } } }),
            tx.paymentReceipt.count({ where: { invoiceId: invoice.id } }),
            tx.insuranceEligibilityCheck.count({ where: { appointmentId } }),
            tx.priorAuthorization.count({ where: { appointmentId } }),
          ]);
          if (activeIntentCount || receiptCount || eligibilityCount || authorizationCount) return false;

          const changed = await tx.appointment.updateMany({
            where: { id: appointmentId, status: "REQUESTED", createdAt: { lte: cutoff } },
            data: { status: "CANCELLED", cancelledAt: now, cancellationReason: "PAYMENT_WINDOW_EXPIRED" },
          });
          if (changed.count !== 1) return false;
          if (appt.slotId) {
            const release = await tx.availabilitySlot.updateMany({
              where: { id: appt.slotId, bookedCount: { gt: 0 } },
              data: { bookedCount: { decrement: 1 }, version: { increment: 1 } },
            });
            if (release.count !== 1) throw new Error("Expiry aborted: slot capacity was inconsistent.");
          }
          await this.audit.writeInTransaction(tx, {
            actorId: "provisional-booking-expiry",
            action: "APPOINTMENT_PAYMENT_WINDOW_EXPIRED",
            objectType: "APPOINTMENT",
            objectId: appointmentId,
            purpose: "PATIENT_SCHEDULING",
            result: "SUCCESS",
            metadata: { ttlMinutes: this.config.ttlMinutes, reason: "NO_ACTIVE_PAYMENT_OR_INSURANCE" },
          });
          return true;
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 });
      } catch (error) {
        // This pinned Prisma engine also surfaces PostgreSQL SQLSTATE 40001
        // as P2010 on SELECT ... FOR UPDATE, not only as P2034. Retry only
        // that exact SQLSTATE; never swallow unrelated failures.
        const serializationConflict = error instanceof Prisma.PrismaClientKnownRequestError &&
          (error.code === "P2034" || (error.code === "P2010" && error.meta?.code === "40001"));
        if (serializationConflict && attempt < 2) continue;
        throw error;
      }
    }
    return false;
  }
}
