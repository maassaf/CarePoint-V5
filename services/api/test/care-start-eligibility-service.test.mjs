import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const oldLoad = Module._load;
const oldTs = require.extensions['.ts'];

test('server care-start eligibility reloads finance and modality facts rather than trusting a client flag', async (t) => {
  require.extensions['.ts'] = (module, path) => module._compile(ts.transpileModule(readFileSync(path, 'utf8'), {
    fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true },
  }).outputText, path);
  Module._load = function (request, parent, isMain) {
    if (request === '../../infrastructure/prisma/prisma.module' && parent?.filename.endsWith('care-start-eligibility.service.ts')) {
      return { PrismaService: class TestPrismaService {} };
    }
    if (request === './professional-decision-read.service' && parent?.filename.endsWith('care-start-eligibility.service.ts')) {
      return { ProfessionalDecisionReadService: class TestDecisionReadService {} };
    }
    return oldLoad.apply(this, arguments);
  };
  const flag = process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
  const target = process.env.CAREPOINT_DEPLOYMENT_TARGET;
  t.after(() => {
    Module._load = oldLoad;
    require.extensions['.ts'] = oldTs;
    if (flag === undefined) delete process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
    else process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = flag;
    if (target === undefined) delete process.env.CAREPOINT_DEPLOYMENT_TARGET;
    else process.env.CAREPOINT_DEPLOYMENT_TARGET = target;
  });

  const modulePath = fileURLToPath(new URL('../src/modules/scheduling/care-start-eligibility.service.ts', import.meta.url));
  const { CareStartEligibilityService } = require(modulePath);
  const now = Date.now();
  const appointment = {
    id: 'booked-care-1', patientId: 'patient-1', providerId: 'doctor-1', serviceId: 'service-1',
    modality: 'TELEMEDICINE', status: 'CONFIRMED', professionalDecisionStatus: 'ACCEPTED',
    startsAt: new Date(now + 5 * 60_000), endsAt: new Date(now + 40 * 60_000),
  };
  const session = {
    status: 'READY', consentId: 'consent-1', patientReadyAt: new Date(now - 60_000),
    providerReadyAt: new Date(now - 60_000),
  };
  const finance = { cleared: true, reason: 'CLEARED' };
  const homeContext = { appointmentId: appointment.id, modality: 'HOME_VISIT',
    addressValidatedAt: null, contactConfirmedAt: null, latitude: 33.89, longitude: 35.5 };
  const requestedIds = [];
  const db = {
    appointment: { findUnique: async ({ where }) => {
      requestedIds.push(where.id);
      return where.id === appointment.id ? { ...appointment } : null;
    } },
    telehealthSession: {
      findUnique: async () => ({ ...session }),
      findMany: async ({ where }) => where.appointmentId.in.includes(appointment.id)
        ? [{ ...session, appointmentId: appointment.id }] : [],
    },
    appointmentVisitContext: { findMany: async ({ where }) => where.appointmentId.in.includes(appointment.id)
      ? [{ ...homeContext }] : [] },
  };
  const reads = { present: async rows => rows.map(row => ({ ...row, financialClearance: { ...finance } })) };
  const eligibility = new CareStartEligibilityService(db, reads);
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v4';
  process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = 'true';

  assert.deepEqual(await eligibility.evaluate(appointment.id, 'VIDEO_JOIN'), {
    appointmentId: appointment.id, allowed: true, reason: 'CLEARED',
  });

  appointment.professionalDecisionStatus = 'PENDING';
  assert.deepEqual(await eligibility.evaluate(appointment.id, 'VIDEO_JOIN'), {
    appointmentId: appointment.id, allowed: false, reason: 'PROFESSIONAL_ACCEPTANCE_PENDING',
  });

  appointment.professionalDecisionStatus = 'DECLINED';
  assert.deepEqual(await eligibility.evaluate(appointment.id, 'VIDEO_JOIN'), {
    appointmentId: appointment.id, allowed: false, reason: 'PROFESSIONAL_DECLINED',
  });

  appointment.professionalDecisionStatus = 'ACCEPTED';
  finance.cleared = false;
  finance.reason = 'PATIENT_PAYMENT_PENDING';
  assert.deepEqual(await eligibility.evaluate(appointment.id, 'VIDEO_JOIN'), {
    appointmentId: appointment.id, allowed: false, reason: 'PATIENT_PAYMENT_PENDING',
  });
  finance.cleared = true;
  finance.reason = 'CLEARED';

  session.consentId = null;
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).reason, 'CONSENT_REQUIRED');
  session.consentId = 'consent-1';
  session.patientReadyAt = null;
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).reason, 'READINESS_REQUIRED');
  session.patientReadyAt = new Date(now - 60_000);
  session.status = 'CANCELLED';
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).reason, 'SESSION_NOT_ACTIVE');
  session.status = 'READY';

  appointment.startsAt = new Date(now + 40 * 60_000);
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).reason, 'WINDOW_NOT_OPEN');
  appointment.startsAt = new Date(now + 5 * 60_000);
  appointment.endsAt = new Date(now - 65 * 60_000);
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).reason, 'WINDOW_CLOSED');
  appointment.endsAt = new Date(now + 40 * 60_000);

  appointment.modality = 'HOME_VISIT';
  assert.equal((await eligibility.evaluate(appointment.id, 'HOME_ARRIVAL')).reason,
    'VISIT_CONTEXT_UNVERIFIED', 'home arrival needs verified address and patient contact from the server');
  homeContext.addressValidatedAt = new Date(now - 3600_000);
  homeContext.contactConfirmedAt = new Date(now - 3600_000);
  assert.deepEqual(await eligibility.evaluate(appointment.id, 'HOME_ARRIVAL'), {
    appointmentId: appointment.id, allowed: true, reason: 'CLEARED',
  }, 'accepted, financed, scheduled home arrival may proceed with verified visit context');
  appointment.professionalDecisionStatus = 'PENDING';
  assert.equal((await eligibility.evaluate(appointment.id, 'HOME_ARRIVAL')).reason, 'PROFESSIONAL_ACCEPTANCE_PENDING');
  appointment.professionalDecisionStatus = 'ACCEPTED';
  finance.cleared = false;
  finance.reason = 'PATIENT_PAYMENT_PENDING';
  assert.equal((await eligibility.evaluate(appointment.id, 'HOME_ARRIVAL')).reason, 'PATIENT_PAYMENT_PENDING');
  finance.cleared = true;
  finance.reason = 'CLEARED';
  appointment.modality = 'CLINIC';
  assert.deepEqual(await eligibility.evaluate(appointment.id, 'CLINIC_START'), {
    appointmentId: appointment.id, allowed: true, reason: 'CLEARED',
  }, 'clinic access can only become READY in the scheduled window and after financial and professional clearance');
  appointment.startsAt = new Date(now + 90 * 60_000);
  assert.equal((await eligibility.evaluate(appointment.id, 'CLINIC_START')).reason, 'CLINIC_WINDOW_NOT_OPEN');
  appointment.startsAt = new Date(now + 5 * 60_000);
  appointment.endsAt = new Date(now - 90 * 60_000);
  assert.equal((await eligibility.evaluate(appointment.id, 'CLINIC_START')).reason, 'CLINIC_WINDOW_CLOSED');
  appointment.endsAt = new Date(now + 40 * 60_000);

  appointment.modality = 'TELEMEDICINE';
  appointment.professionalDecisionStatus = null;
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v3';
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).allowed, true,
    'V4-only flag cannot silently enforce professional acceptance in V3');
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v4';
  assert.equal((await eligibility.evaluate(appointment.id, 'VIDEO_JOIN')).allowed, false);

  appointment.professionalDecisionStatus = 'PENDING';
  await assert.rejects(() => eligibility.assertCanStartCare(appointment.id, 'VIDEO_JOIN'), error =>
    error?.status === 409 && error?.message === 'PROFESSIONAL_ACCEPTANCE_PENDING');
  await assert.rejects(() => eligibility.evaluate('not-an-appointment', 'VIDEO_JOIN'), error => error?.status === 404);
  assert.ok(requestedIds.length >= 12, 'each evaluation must reload the current appointment');

  appointment.professionalDecisionStatus = 'ACCEPTED';
  const clinic = { ...appointment, id: 'booked-clinic-2', modality: 'CLINIC' };
  const list = await eligibility.present([{ ...appointment }, clinic]);
  assert.deepEqual(list.map(row => [row.canStartCare, row.careStartReason]), [
    [true, 'CLEARED'],
    [true, 'CLEARED'],
  ], 'the list must derive care-start status from the same real rule, not client-computed flags');
  assert.equal(list[1].professionalDecisionStatus, 'ACCEPTED');
});
