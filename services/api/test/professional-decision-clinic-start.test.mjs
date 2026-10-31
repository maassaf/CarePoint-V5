import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const { BadRequestException, ConflictException, ForbiddenException } = require('@nestjs/common');

test('clinic start requires assigned active clinician, attested presence and freshly cleared V4 finance/decision', async t => {
  const oldLoader = Module._load;
  const oldTs = require.extensions['.ts'];
  const priorTarget = process.env.CAREPOINT_DEPLOYMENT_TARGET;
  const priorFlag = process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
  require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022, experimentalDecorators: true, emitDecoratorMetadata: true },
  }).outputText, filename);
  Module._load = function(request, parent, isMain) {
    if (parent?.filename.endsWith('clinic-care-start.service.ts') && [
      '../../infrastructure/prisma/prisma.module',
      '../../infrastructure/audit/audit.service',
      '../providers/provider-category-capability.service',
      './care-start-eligibility.service',
    ].includes(request)) return {
      PrismaService: class {}, DatabaseAuditService: class {},
      ProviderCategoryCapabilityService: class {}, CareStartEligibilityService: class {},
    };
    return oldLoader.apply(this, arguments);
  };
  t.after(() => {
    Module._load = oldLoader;
    require.extensions['.ts'] = oldTs;
    if (priorTarget == null) delete process.env.CAREPOINT_DEPLOYMENT_TARGET;
    else process.env.CAREPOINT_DEPLOYMENT_TARGET = priorTarget;
    if (priorFlag == null) delete process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
    else process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = priorFlag;
  });

  const { ClinicCareStartService } = require(fileURLToPath(new URL(
    '../src/modules/scheduling/clinic-care-start.service.ts', import.meta.url)));
  const doctor = { accountId: 'doctor-user', role: 'DOCTOR' };
  const intruder = { accountId: 'intruder-user', role: 'DOCTOR' };
  const appointment = { id: 'clinic-appt', providerId: 'doctor-provider', patientId: 'patient-1',
    modality: 'CLINIC', status: 'CONFIRMED', service: { providerId: 'doctor-provider' } };
  const events = [], audits = [], gateCalls = [];
  let financeCleared = false;
  let decisionAccepted = false;
  let locked = false;
  const db = {
    async $transaction(fn) {
      return fn({
        async $queryRaw() { locked = true; return [{ id: appointment.id }]; },
        appointment: { async findUnique() { return { ...appointment }; } },
        provider: { async findUnique({ where }) {
          return where.userId === doctor.accountId
            ? { id: 'doctor-provider', userId: doctor.accountId, status: 'ACTIVE', class: 'DOCTOR' }
            : { id: 'other-provider', userId: intruder.accountId, status: 'ACTIVE', class: 'DOCTOR' };
        } },
        providerWorkflowEvent: {
          async findUnique({ where }) { return events.find(e => e.idempotencyKey === where.idempotencyKey) ?? null; },
          async findFirst({ where }) { return events.find(e => e.contextId === where.contextId && e.eventType === where.eventType) ?? null; },
          async create({ data }) {
            assert.equal(locked, true, 'event must be inserted under appointment lock');
            const event = { ...data, id: `event-${events.length + 1}`, occurredAt: new Date() };
            events.push(event);
            return event;
          },
        },
      });
    },
  };
  const audit = {
    async reserveIntegrityChainForSerializableTransaction() {},
    async writeClinicalInTransaction(_tx, record) { audits.push(record); },
  };
  const capabilities = { async assertAvailabilityModality(_principal, modality) {
    assert.equal(modality, 'CLINIC');
  } };
  const gate = { async assertCanStartCare(id, action) {
    gateCalls.push([id, action]);
    if (!decisionAccepted) throw new ConflictException('PROFESSIONAL_ACCEPTANCE_PENDING');
    if (!financeCleared) throw new ConflictException('PATIENT_PAYMENT_PENDING');
  } };
  const service = new ClinicCareStartService(db, audit, capabilities, gate);
  const body = { attendanceConfirmed: true, idempotencyKey: 'clinic-run-A' };
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v4';
  process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = 'true';

  await assert.rejects(() => service.start(doctor, appointment.id,
    { ...body, attendanceConfirmed: false }), BadRequestException);
  assert.equal(events.length, 0);
  await assert.rejects(() => service.start(intruder, appointment.id, body), ForbiddenException);
  assert.equal(events.length, 0, 'another provider cannot register clinical start');
  await assert.rejects(() => service.start(doctor, appointment.id, body), ConflictException);
  assert.equal(events.length, 0, 'paid but unaccepted cannot start');

  decisionAccepted = true;
  await assert.rejects(() => service.start(doctor, appointment.id, body), ConflictException);
  assert.equal(events.length, 0, 'accepted but unpaid cannot start');
  financeCleared = true;
  const first = await service.start(doctor, appointment.id, body);
  assert.equal(first.workflowEvent.eventType, 'CLINIC_STARTED');
  assert.equal(events.length, 1);
  assert.deepEqual(gateCalls.at(-1), [appointment.id, 'CLINIC_START']);
  assert.equal(audits.length, 1, 'one audit written with the clinical event');
  const replay = await service.start(doctor, appointment.id, body);
  assert.equal(replay.replayed, true);
  assert.equal(events.length, 1, 'same idempotency key cannot create another start');
  await assert.rejects(() => service.start(doctor, appointment.id,
    { ...body, idempotencyKey: 'clinic-run-B' }), ConflictException);
  assert.equal(events.length, 1, 'a new key cannot cause a second clinical start');

  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v3';
  await assert.rejects(() => service.start(doctor, appointment.id,
    { ...body, idempotencyKey: 'clinic-v3' }), ConflictException);
  assert.equal(events.length, 1, 'the new API must be unavailable outside V4 rollout');
});
