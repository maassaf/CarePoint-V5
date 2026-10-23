import { Injectable, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { DatabaseAuditService } from "../../infrastructure/audit/audit.service";
import { ProfessionalDeclineCompensationService } from "./professional-decline-compensation.service";

export interface ProfessionalCompensationWorkerConfiguration {
  enabled: boolean;
  pollMs: number;
  batchSize: number;
  leaseSeconds: number;
  maxAttempts: number;
  retryBaseSeconds: number;
}

export interface ProfessionalCompensationWorkerResult {
  recovered: number;
  processed: number;
  succeeded: number;
  pending: number;
  failed: number;
  errors: number;
}

const PERMANENT_ERRORS = new Set([
  "UNMATCHED_CAPTURED_FUNDS", "AUTH_AMOUNT_UNKNOWN", "UNMATCHED_FINANCIAL_EXPOSURE",
  "INVALID_PAYMENT_SOURCE", "INVALID_INSURANCE_AUTHORIZATION", "INVALID_COMPENSATION_AMOUNT",
  "PAYMENT_APPOINTMENT_MISMATCH", "INSURANCE_APPOINTMENT_MISMATCH",
  "REFUND_IDEMPOTENCY_CONFLICT", "REFUND_EXCEEDS_CAPTURE", "REFUND_LEDGER_MISMATCH",
]);

function positiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : fallback;
}

export function professionalCompensationWorkerConfiguration(
  env: NodeJS.ProcessEnv = process.env,
): ProfessionalCompensationWorkerConfiguration {
  return {
    enabled: env.CAREPOINT_DEPLOYMENT_TARGET === "v4"
      && env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED === "true"
      && env.CAREPOINT_V4_COMPENSATION_WORKER_ENABLED === "true",
    pollMs: positiveInt(env.CAREPOINT_V4_COMPENSATION_POLL_MS, 10_000, 60_000),
    batchSize: positiveInt(env.CAREPOINT_V4_COMPENSATION_BATCH_SIZE, 20, 100),
    leaseSeconds: positiveInt(env.CAREPOINT_V4_COMPENSATION_LEASE_SECONDS, 180, 1_800),
    maxAttempts: positiveInt(env.CAREPOINT_V4_COMPENSATION_MAX_ATTEMPTS, 5, 20),
    retryBaseSeconds: positiveInt(env.CAREPOINT_V4_COMPENSATION_RETRY_BASE_SECONDS, 15, 300),
  };
}

@Injectable()
export class ProfessionalDeclineCompensationWorkerService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly compensation: ProfessionalDeclineCompensationService,
    private readonly audit: DatabaseAuditService,
  ) {}

  onModuleInit(): void {
    const cfg = professionalCompensationWorkerConfiguration();
    if (!cfg.enabled) return;
    this.timer = setInterval(() => { void this.runOnce(); }, cfg.pollMs);
    this.timer.unref?.();
    void this.runOnce();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async runOnce(
    now: Date = new Date(),
    cfg: ProfessionalCompensationWorkerConfiguration = professionalCompensationWorkerConfiguration(),
  ): Promise<ProfessionalCompensationWorkerResult> {
    const result: ProfessionalCompensationWorkerResult = {
      recovered: 0, processed: 0, succeeded: 0, pending: 0, failed: 0, errors: 0,
    };
    if (!cfg.enabled || this.running) return result;
    this.running = true;
    try {
      // A crash must not strand PROCESSING forever. The gateway idempotency
      // key and per-attempt acknowledgement fence protect overlapping retries.
      const expired = await this.prisma.professionalDeclineCompensationJob.findMany({
        where: { status: "PROCESSING", leaseUntil: { lte: now } },
        orderBy: { updatedAt: "asc" }, take: cfg.batchSize,
      });
      for (const job of expired) {
        const exhausted = job.attemptCount >= cfg.maxAttempts;
        const changed = await this.prisma.professionalDeclineCompensationJob.updateMany({
          where: { id: job.id, status: "PROCESSING", leaseUntil: { lte: now } },
          data: exhausted ? { status: "FAILED", leaseUntil: null, lastErrorCode: "COMPENSATION_MAX_ATTEMPTS" }
            : { status: "PENDING", leaseUntil: null, nextAttemptAt: now, lastErrorCode: "LEASE_EXPIRED" },
        });
        if (changed.count && !exhausted) result.recovered += 1;
      }

      const retryable = await this.prisma.professionalDeclineCompensationJob.findMany({
        where: { status: "FAILED", nextAttemptAt: { lte: now }, attemptCount: { lt: cfg.maxAttempts } },
        orderBy: { nextAttemptAt: "asc" }, take: cfg.batchSize,
      });
      for (const job of retryable) {
        if (PERMANENT_ERRORS.has(job.lastErrorCode ?? "")) continue;
        const changed = await this.prisma.professionalDeclineCompensationJob.updateMany({
          where: { id: job.id, status: "FAILED", attemptCount: job.attemptCount },
          data: { status: "PENDING", nextAttemptAt: now },
        });
        if (changed.count) result.recovered += 1;
      }

      const candidates = await this.prisma.professionalDeclineCompensationJob.findMany({
        where: { status: "PENDING", nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: "asc" }, take: cfg.batchSize,
      });
      for (const candidate of candidates) {
        const settled = await this.compensation.compensateDecline(candidate.id);
        result.processed += 1;
        if (settled.status === "SUCCEEDED") {
          result.succeeded += 1;
          continue;
        }
        if (settled.status === "PENDING") result.pending += 1;
        else result.failed += 1;
        const current = await this.prisma.professionalDeclineCompensationJob.findUnique({ where: { id: candidate.id } });
        if (!current || (current.status !== "PENDING" && current.status !== "FAILED")) continue;
        if (current.attemptCount >= cfg.maxAttempts) {
          await this.audit.write({
            actorId: "professional-compensation-worker", action: "PROFESSIONAL_COMPENSATION_EXHAUSTED",
            objectType: "PROFESSIONAL_DECLINE_COMPENSATION", objectId: candidate.id,
            result: "FAILED", purpose: "SYSTEM_ACCESS",
            metadata: { sourceKind: current.sourceKind, amountMinor: current.amountMinor,
              currency: current.currency, attemptCount: current.attemptCount, lastErrorCode: current.lastErrorCode },
          }).catch(() => undefined);
          continue;
        }
        const seconds = Math.min(900, cfg.retryBaseSeconds * 2 ** Math.max(0, current.attemptCount - 1));
        await this.prisma.professionalDeclineCompensationJob.updateMany({
          where: { id: current.id, status: current.status, attemptCount: current.attemptCount },
          data: { nextAttemptAt: new Date(now.getTime() + seconds * 1000) },
        });
      }
    } catch {
      // Transient DB/transport outages must not reject an interval callback;
      // unacknowledged financial jobs remain in the durable outbox.
      result.errors += 1;
    } finally {
      this.running = false;
    }
    return result;
  }
}
