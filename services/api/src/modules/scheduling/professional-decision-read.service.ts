import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/prisma/prisma.module";
import { decideScheduledCareFinancialClearance } from "../telehealth/telehealth-financial-clearance.engine";
import { presentProfessionalAppointment } from "./professional-decision.read";

type AppointmentRow = {
  id: string; patientId: string; providerId: string; serviceId: string;
  modality: string; status: string; professionalDecisionStatus: string | null;
};

/** Adds independent decision/finance status only AFTER authenticated, scoped
 * scheduling.listPatientAppointments/listProviderAppointments have filtered rows.
 * The financial field is descriptive; Task 5 owns authoritative start gating.
 */
@Injectable()
export class ProfessionalDecisionReadService {
  constructor(private readonly prisma: PrismaService) {}

  /** Called only after decideAppointment has authenticated and authorized the actor. */
  async decisionReadback(appointmentId: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      select: {
        id: true, patientId: true, providerId: true, serviceId: true,
        modality: true, status: true, professionalDecisionStatus: true,
      },
    });
    if (!appointment) throw new ServiceUnavailableException("DECISION_READBACK_UNAVAILABLE");
    const [projected] = await this.present([appointment]);
    if (!projected) throw new ServiceUnavailableException("DECISION_READBACK_UNAVAILABLE");
    return {
      financialClearance: projected.financialClearance,
      compensationStatus: projected.compensationStatus,
    };
  }

  async present<T extends AppointmentRow>(rows: T[]) {
    if (!rows.length) return [];
    const appointmentIds = rows.map((row) => row.id);
    const [events, invoices, snapshots, eligibilities] = await Promise.all([
      this.prisma.appointmentProfessionalDecisionEvent.findMany({ where: { appointmentId: { in: appointmentIds } } }),
      this.prisma.invoice.findMany({ where: { appointmentId: { in: appointmentIds } } }),
      this.prisma.pricingSnapshot.findMany({ where: { appointmentId: { in: appointmentIds } } }),
      this.prisma.insuranceEligibilityCheck.findMany({
        where: { appointmentId: { in: appointmentIds } },
        orderBy: [{ checkedAt: "desc" }, { createdAt: "desc" }],
      }),
    ]);

    const invoiceIds = invoices.map((invoice) => invoice.id);
    const coverageIds = [...new Set(eligibilities.map((entry) => entry.coverageId))];
    const eventIds = events.map((event) => event.id);
    const [receipts, pendingRefunds, coverages, authorizations, jobs] = await Promise.all([
      this.prisma.paymentReceipt.findMany({
        where: { invoiceId: { in: invoiceIds } },
        select: { invoiceId: true, patientId: true, providerId: true, amountMinor: true, currency: true },
      }),
      this.prisma.paymentRefund.findMany({
        where: { invoiceId: { in: invoiceIds }, status: "PENDING" },
        select: { invoiceId: true },
      }),
      this.prisma.insuranceCoverage.findMany({ where: { id: { in: coverageIds } } }),
      this.prisma.priorAuthorization.findMany({
        where: { appointmentId: { in: appointmentIds }, coverageId: { in: coverageIds } },
        orderBy: { createdAt: "desc" },
      }),
      this.prisma.professionalDeclineCompensationJob.findMany({
        where: { decisionEventId: { in: eventIds } },
        select: { decisionEventId: true, status: true },
      }),
    ]);

    const eventByAppointment = new Map(events.map((event) => [event.appointmentId, event]));
    const invoiceByAppointment = new Map(invoices.map((invoice) => [invoice.appointmentId, invoice]));
    const snapshotByAppointment = new Map(snapshots.map((snapshot) => [snapshot.appointmentId, snapshot]));
    const eligibilityByAppointment = new Map<string, (typeof eligibilities)[number]>();
    for (const eligibility of eligibilities) {
      if (!eligibilityByAppointment.has(eligibility.appointmentId)) {
        eligibilityByAppointment.set(eligibility.appointmentId, eligibility);
      }
    }
    const coverageById = new Map(coverages.map((coverage) => [coverage.id, coverage]));
    const authorizationByAppointmentAndCoverage = new Map<string, (typeof authorizations)[number]>();
    for (const authorization of authorizations) {
      const key = `${authorization.appointmentId}:${authorization.coverageId}`;
      if (!authorizationByAppointmentAndCoverage.has(key)) {
        authorizationByAppointmentAndCoverage.set(key, authorization);
      }
    }
    const receiptByInvoice = new Map<string, typeof receipts>();
    for (const receipt of receipts) {
      const group = receiptByInvoice.get(receipt.invoiceId) ?? [];
      group.push(receipt);
      receiptByInvoice.set(receipt.invoiceId, group);
    }
    const pendingRefundsByInvoice = new Map<string, number>();
    for (const refund of pendingRefunds) {
      pendingRefundsByInvoice.set(refund.invoiceId, (pendingRefundsByInvoice.get(refund.invoiceId) ?? 0) + 1);
    }
    const jobsByEvent = new Map<string, typeof jobs>();
    for (const job of jobs) {
      const group = jobsByEvent.get(job.decisionEventId) ?? [];
      group.push(job);
      jobsByEvent.set(job.decisionEventId, group);
    }

    const now = new Date();
    return rows.map((appointment) => {
      const invoice = invoiceByAppointment.get(appointment.id) ?? null;
      const snapshot = snapshotByAppointment.get(appointment.id) ?? null;
      const eligibility = eligibilityByAppointment.get(appointment.id) ?? null;
      const coverage = eligibility ? coverageById.get(eligibility.coverageId) ?? null : null;
      const authorization = eligibility
        ? authorizationByAppointmentAndCoverage.get(`${appointment.id}:${eligibility.coverageId}`) ?? null
        : null;
      const event = eventByAppointment.get(appointment.id) ?? null;
      const financialClearance = decideScheduledCareFinancialClearance({
        appointment: {
          id: appointment.id, patientId: appointment.patientId,
          providerId: appointment.providerId, serviceId: appointment.serviceId,
          modality: appointment.modality, status: appointment.status,
        },
        invoice, snapshot,
        receipts: invoice ? receiptByInvoice.get(invoice.id) ?? [] : [],
        pendingRefundCount: invoice ? pendingRefundsByInvoice.get(invoice.id) ?? 0 : 0,
        coverage, eligibility, authorization, now,
      });
      return presentProfessionalAppointment(appointment, event, financialClearance,
        event ? jobsByEvent.get(event.id) ?? [] : []);
    });
  }
}
