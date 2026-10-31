/**
 * Executed only against an explicitly disposable synthetic PostgreSQL database.
 * A failure must never fall back to the V4/V3 databases.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { assertDisposableProfessionalAcceptanceDatabase } from './professional-decision-disposable-db.guard.mjs';
import { reserveCapturedRefund } from '../src/modules/billing/refund-reservation.ts';

assertDisposableProfessionalAcceptanceDatabase(process.env);

const prisma = new PrismaClient();
const unique = (prefix) => `${prefix}-${randomUUID()}`;
let providerId, patientId, serviceId;
let fixtureIndex = 0;

async function createCapturedIntent(amountMinor = 10000) {
  // Keep synthetic visits disjoint: PostgreSQL excludes overlapping slots per provider.
  const startsAt = new Date(Date.parse('2026-11-20T12:00:00.000Z') + 2 * 3600000 * fixtureIndex++);
  const endsAt = new Date(startsAt.getTime() + 3600000);
  const appointment = await prisma.appointment.create({ data: {
    patientId, providerId, serviceId, modality: 'CLINIC',
    startsAt, endsAt, status: 'CONFIRMED',
  } });
  const snapshot = await prisma.pricingSnapshot.create({ data: {
    appointmentId: appointment.id, patientId, providerId, serviceId, modality: 'CLINIC',
    serviceName: 'Synthetic refund guard', currency: 'SAR', unitPriceMinor: amountMinor, totalMinor: amountMinor,
  } });
  const invoice = await prisma.invoice.create({ data: {
    number: unique('synthetic-invoice'), appointmentId: appointment.id, pricingSnapshotId: snapshot.id,
    patientId, providerId, currency: 'SAR', totalMinor: amountMinor,
    patientResponsibilityMinor: amountMinor, insurerResponsibilityMinor: 0,
    amountPaidMinor: amountMinor, amountRefundedMinor: 0, balanceDueMinor: 0, status: 'PAID',
  } });
  const intent = await prisma.paymentIntent.create({ data: {
    invoiceId: invoice.id, patientId, providerId, amountMinor, currency: 'SAR',
    gateway: 'MOCK_PSP', gatewayIntentRef: unique('synthetic-capture'),
    idempotencyKey: unique('synthetic-payment'), status: 'SUCCEEDED',
  } });
  return intent;
}

test('real PostgreSQL refund capacity is reserved before any external PSP call', async (t) => {
  await prisma.$connect();
  try {
    const doctorUser = await prisma.user.create({ data: {
      email: `${randomUUID()}@synthetic.profacc.invalid`, role: 'DOCTOR',
      passwordHash: 'not-a-real-password',
    } });
    const patientUser = await prisma.user.create({ data: {
      email: `${randomUUID()}@synthetic.profacc.invalid`, role: 'PATIENT',
      passwordHash: 'not-a-real-password',
    } });
    const provider = await prisma.provider.create({ data: {
      userId: doctorUser.id, class: 'DOCTOR', status: 'ACTIVE', displayName: 'Synthetic provider',
    } });
    const patient = await prisma.patientProfile.create({ data: {
      userId: patientUser.id, firstName: 'Synthetic', lastName: 'Refund',
    } });
    const service = await prisma.service.create({ data: {
      providerId: provider.id, name: 'Synthetic refund guard', currency: 'SAR',
    } });
    providerId = provider.id; patientId = patient.id; serviceId = service.id;

    await t.test('parallel operator and decline refunds cannot reserve 16000 from a 10000 capture', async () => {
      const intent = await createCapturedIntent();
      const sentToPsp = [];
      const claim = async (source) => {
        const reservation = await reserveCapturedRefund(prisma, {
          paymentIntentId: intent.id, idempotencyKey: unique(source),
          amountMinor: 8000, currency: 'SAR', reason: source,
        });
        sentToPsp.push(reservation.refund.id);
        return reservation;
      };
      const outcomes = await Promise.allSettled([claim('operator'), claim('professional-decline')]);
      assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1);
      assert.equal(outcomes.filter(r => r.status === 'rejected').length, 1);
      assert.match(String(outcomes.find(r => r.status === 'rejected').reason), /REFUND_EXCEEDS_CAPTURE/);
      const rows = await prisma.paymentRefund.findMany({ where: { paymentIntentId: intent.id } });
      assert.equal(rows.filter(r => r.status === 'PENDING').reduce((sum, r) => sum + r.amountMinor, 0), 8000);
      assert.equal(sentToPsp.length, 1, 'losing reservation must never call the gateway');
    });

    await t.test('same-key replay uses the original reservation and mismatched amount is rejected', async () => {
      const intent = await createCapturedIntent();
      const idempotencyKey = unique('idempotent-refund');
      const original = await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey, amountMinor: 7000, currency: 'SAR',
      });
      const replay = await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey, amountMinor: 7000, currency: 'SAR',
      });
      assert.equal(replay.refund.id, original.refund.id);
      assert.equal(replay.createdOrReopened, false);
      await assert.rejects(reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey, amountMinor: 6000, currency: 'SAR',
      }), /REFUND_IDEMPOTENCY_CONFLICT/);
      assert.equal(await prisma.paymentRefund.count({ where: { paymentIntentId: intent.id } }), 1);
    });

    await t.test('FAILED replay must reclaim capacity if another refund reserved it meanwhile', async () => {
      const intent = await createCapturedIntent();
      const firstKey = unique('failed-operator');
      const first = await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: firstKey, amountMinor: 8000, currency: 'SAR',
      });
      await prisma.paymentRefund.update({ where: { id: first.refund.id }, data: { status: 'FAILED' } });
      await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: unique('other-pending'),
        amountMinor: 8000, currency: 'SAR',
      });
      await assert.rejects(reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: firstKey, amountMinor: 8000, currency: 'SAR',
      }), /REFUND_EXCEEDS_CAPTURE/);
      assert.equal((await prisma.paymentRefund.findUniqueOrThrow({ where: { id: first.refund.id } })).status, 'FAILED');
    });

    await t.test('successful and pending refunds share one capture-wide monetary ceiling', async () => {
      const intent = await createCapturedIntent();
      const settled = await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: unique('already-refunded'),
        amountMinor: 4000, currency: 'SAR',
      });
      await prisma.paymentRefund.update({ where: { id: settled.refund.id }, data: { status: 'SUCCEEDED' } });
      await reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: unique('reserved'),
        amountMinor: 6000, currency: 'SAR',
      });
      await assert.rejects(reserveCapturedRefund(prisma, {
        paymentIntentId: intent.id, idempotencyKey: unique('over-limit'),
        amountMinor: 1, currency: 'SAR',
      }), /REFUND_EXCEEDS_CAPTURE/);
    });
  } finally {
    await prisma.$disconnect();
  }
});
