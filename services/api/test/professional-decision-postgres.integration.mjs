/**
 * Executes only against a disposable, explicitly named synthetic PostgreSQL DB.
 * The harness supplies DATABASE_URL; never point this file at V3 or active V4.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { PrismaClient, Prisma } from '@prisma/client';
import { assertDisposableProfessionalAcceptanceDatabase } from './professional-decision-disposable-db.guard.mjs';
import { evaluateProfessionalDecision } from '../src/modules/scheduling/professional-decision.policy.ts';
import { persistProfessionalDecision, runSerializableDecisionWithRetry } from '../src/modules/scheduling/professional-decision.transaction.ts';

assertDisposableProfessionalAcceptanceDatabase(process.env);

const prisma = new PrismaClient();
const now = new Date('2026-10-23T12:00:00Z');
const actor = { accountId: '', role: 'DOCTOR' };
const realAudit = {
  reserveIntegrityChainForSerializableTransaction: async () => {},
  writeClinicalInTransaction: async (tx, input) => {
    await tx.auditEvent.create({ data: {
      actorId: input.actorId, action: input.action, objectType: input.objectType,
      objectId: input.objectId, result: input.result, metadata: input.metadata,
    } });
  },
};

let patientId;
let providerId;
let serviceId;
let patientUserId;

async function setup() {
  const doctorUser = await prisma.user.create({ data: {
    email: 'synthetic-clinician@profacc.invalid', role: 'DOCTOR', passwordHash: 'not-a-real-password',
  } });
  const patientUser = await prisma.user.create({ data: {
    email: 'synthetic-patient@profacc.invalid', role: 'PATIENT', passwordHash: 'not-a-real-password',
  } });
  const provider = await prisma.provider.create({ data: {
    userId: doctorUser.id, class: 'DOCTOR', status: 'ACTIVE', displayName: 'Synthetic clinician',
  } });
  const patient = await prisma.patientProfile.create({ data: {
    userId: patientUser.id, firstName: 'Synthetic', lastName: 'Patient',
  } });
  const service = await prisma.service.create({ data: {
    providerId: provider.id, name: 'Synthetic clinical service', currency: 'SAR',
  } });
  actor.accountId = doctorUser.id;
  patientUserId = patientUser.id;
  providerId = provider.id;
  patientId = patient.id;
  serviceId = service.id;
}

async function freshAppointment(index) {
  const startsAt = new Date(Date.UTC(2026, 10, 10 + index, 10, 0, 0));
  const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
  const slot = await prisma.availabilitySlot.create({ data: {
    providerId, serviceId, modality: 'CLINIC', startsAt, endsAt,
    capacity: 1, bookedCount: 1,
  } });
  const appointment = await prisma.appointment.create({ data: {
    patientId, providerId, serviceId, slotId: slot.id, modality: 'CLINIC',
    startsAt, endsAt, status: 'CONFIRMED', professionalDecisionStatus: 'PENDING',
  } });
  return { appointment, slot };
}

async function decide(id, decision, suffix, reason, audit = realAudit) {
  return runSerializableDecisionWithRetry(() => prisma.$transaction(
    (tx) => persistProfessionalDecision(tx, audit, evaluateProfessionalDecision,
      id, actor, { decision, idempotencyKey: `synthetic-${suffix}-idempotency`, ...(reason ? { reason } : {}) }, now),
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  ));
}

test('real serializable PostgreSQL professional decision invariants', async (t) => {
  await prisma.$connect();
  try {
    await setup();

    await t.test('accept and exact retry preserve one immutable event and one committed audit', async () => {
      const { appointment, slot } = await freshAppointment(1);
      const first = await decide(appointment.id, 'ACCEPTED', 'accept');
      const second = await decide(appointment.id, 'ACCEPTED', 'accept');
      assert.deepEqual(second, { ...first, replayed: true });
      assert.equal(await prisma.appointmentProfessionalDecisionEvent.count({ where: { appointmentId: appointment.id } }), 1);
      assert.equal(await prisma.auditEvent.count({ where: { objectId: appointment.id, action: 'APPOINTMENT_PROFESSIONAL_ACCEPTED' } }), 1);
      assert.equal((await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slot.id } })).bookedCount, 1);
    });

    await t.test('decline persists mixed card/insurance jobs and releases capacity once', async () => {
      const { appointment, slot } = await freshAppointment(2);
      const price = await prisma.pricingSnapshot.create({ data: {
        appointmentId: appointment.id, patientId, providerId, serviceId, modality: 'CLINIC',
        serviceName: 'Synthetic', currency: 'SAR', unitPriceMinor: 17000, totalMinor: 17000,
      } });
      const invoice = await prisma.invoice.create({ data: {
        number: 'PROFACC-SYNTHETIC-0001', appointmentId: appointment.id,
        pricingSnapshotId: price.id, patientId, providerId, currency: 'SAR',
        totalMinor: 17000, patientResponsibilityMinor: 5100, insurerResponsibilityMinor: 11900,
        amountPaidMinor: 5100, balanceDueMinor: 0, status: 'PAID',
      } });
      const capture = await prisma.paymentIntent.create({ data: {
        invoiceId: invoice.id, patientId, providerId, amountMinor: 5100, currency: 'SAR',
        gateway: 'SYNTHETIC', status: 'SUCCEEDED', idempotencyKey: 'synthetic-charge-one',
      } });
      const coverage = await prisma.insuranceCoverage.create({ data: {
        patientId, payerCode: 'PROFACC_SYNTHETIC', payerName: 'Synthetic test insurer',
        externalPolicyRef: 'SYNTHETIC-POLICY-001',
      } });
      const authorization = await prisma.priorAuthorization.create({ data: {
        appointmentId: appointment.id, coverageId: coverage.id, patientId, providerId,
        idempotencyKey: 'synthetic-auth-one', gateway: 'SYNTHETIC',
        status: 'APPROVED', approvedAmountMinor: 11900,
      } });
      const first = await decide(appointment.id, 'DECLINED', 'decline', 'Clinician unavailable');
      assert.equal(first.compensationJobs, 2);
      const second = await decide(appointment.id, 'DECLINED', 'decline', 'Clinician unavailable');
      assert.deepEqual(second, { ...first, replayed: true });
      const jobs = await prisma.professionalDeclineCompensationJob.findMany({ where: { decisionEventId: first.decisionEventId } });
      assert.deepEqual(jobs.map(j => [j.sourceKind, j.sourceRef, j.amountMinor]).sort(), [
        ['CARD_PAYMENT', capture.id, 5100], ['INSURANCE_AUTHORIZATION', authorization.id, 11900],
      ].sort());
      assert.equal((await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } })).status, 'CANCELLED');
      assert.equal((await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slot.id } })).bookedCount, 0);
      assert.equal(await prisma.appointmentProfessionalDecisionEvent.count({ where: { appointmentId: appointment.id } }), 1);
    });

    await t.test('audit failure rolls back appointment update and event atomically', async () => {
      const { appointment, slot } = await freshAppointment(3);
      const failingAudit = {
        reserveIntegrityChainForSerializableTransaction: async () => {},
        writeClinicalInTransaction: async () => { throw new Error('synthetic audit abort'); },
      };
      await assert.rejects(decide(appointment.id, 'DECLINED', 'rollback', 'Synthetic failure', failingAudit),
        /synthetic audit abort/);
      assert.equal((await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } })).professionalDecisionStatus, 'PENDING');
      assert.equal((await prisma.availabilitySlot.findUniqueOrThrow({ where: { id: slot.id } })).bookedCount, 1);
      assert.equal(await prisma.appointmentProfessionalDecisionEvent.count({ where: { appointmentId: appointment.id } }), 0);
    });

    await t.test('opposite concurrent decisions yield one winner and one safe conflict', async () => {
      const { appointment } = await freshAppointment(4);
      const results = await Promise.allSettled([
        decide(appointment.id, 'ACCEPTED', 'race-accept'),
        decide(appointment.id, 'DECLINED', 'race-decline', 'Unavailable'),
      ]);
      assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal(results.filter(r => r.status === 'rejected').length, 1);
      assert.equal(await prisma.appointmentProfessionalDecisionEvent.count({ where: { appointmentId: appointment.id } }), 1);
    });

    assert.ok(patientUserId);
  } finally {
    await prisma.$disconnect();
  }
});
