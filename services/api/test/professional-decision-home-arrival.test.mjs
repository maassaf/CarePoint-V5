import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const { ConflictException } = require('@nestjs/common');

test('home arrival and first completion check fresh V4 clearance after ownership and before workflow effects', async (t) => {
  const priorLoad = Module._load;
  const priorTs = require.extensions['.ts'];
  const priorTarget = process.env.CAREPOINT_DEPLOYMENT_TARGET;
  const priorFlag = process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
  require.extensions['.ts'] = (module, path) => module._compile(ts.transpileModule(readFileSync(path, 'utf8'), {
    fileName: path, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true },
  }).outputText, path);
  Module._load = function (request, parent, isMain) {
    if (parent?.filename.endsWith('provider-workflow.service.ts') && [
      '../../infrastructure/prisma/prisma.module', '../../infrastructure/audit/audit.service',
      '../providers/provider-category-capability.service', '../scheduling/care-start-eligibility.service',
    ].includes(request)) {
      return { PrismaService: class {}, DatabaseAuditService: class {},
        ProviderCategoryCapabilityService: class {}, CareStartEligibilityService: class {} };
    }
    return priorLoad.apply(this, arguments);
  };
  t.after(() => {
    Module._load = priorLoad; require.extensions['.ts'] = priorTs;
    if (priorTarget == null) delete process.env.CAREPOINT_DEPLOYMENT_TARGET;
    else process.env.CAREPOINT_DEPLOYMENT_TARGET = priorTarget;
    if (priorFlag == null) delete process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED;
    else process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = priorFlag;
  });

  const path = fileURLToPath(new URL('../src/modules/provider-workflow/provider-workflow.service.ts', import.meta.url));
  const { ProviderWorkflowService } = require(path);
  const principal = { accountId: 'actor-provider-1', role: 'OTHER_PROVIDER' };
  const appointment = { id: 'appt-home-1', patientId: 'patient-1', status: 'CONFIRMED' };
  const checks = [], events = [];
  let allowed = false;
  let reassigned = false;
  const gate = { async assertCanStartCare(id, action) {
    checks.push({ id, action });
    if (!allowed) throw new ConflictException('PROFESSIONAL_ACCEPTANCE_PENDING');
  } };
  const db = {
    appointment: { async findFirst({ where }) {
      assert.equal(where.providerId, 'provider-1');
      assert.equal(where.modality, 'HOME_VISIT');
      return where.id === appointment.id ? appointment : null;
    } },
    providerCategoryFormResponse: { async findFirst() { return { id: 'form-1', sequence: 1 }; } },
    providerWorkflowEvent: {
      async findUnique() { return null; },
      async create({ data }) {
        events.push(data);
        return { ...data, id: 'persisted-home-event', occurredAt: new Date() };
      },
    },
    async $transaction(operation) {
      return operation({
        async $queryRaw() { return [{ id: appointment.id }]; },
        appointment: { async findUnique() {
          return {
            ...appointment, modality: 'HOME_VISIT',
            providerId: reassigned ? 'provider-2' : 'provider-1',
          };
        } },
        providerWorkflowEvent: this.providerWorkflowEvent,
      });
    },
  };
  const capabilities = { async assertWorkflowCapability() {
    return { providerId: 'provider-1', categoryId: 'lab-category' };
  } };
  const workflow = new ProviderWorkflowService(db, { write: async () => {} }, capabilities, gate);
  workflow.recordOnce = async record => { events.push(record); return record; };
  workflow.auditWorkflow = async () => {};
  workflow.present = result => result;
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v4';
  process.env.CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED = 'true';

  await assert.rejects(() => workflow.arriveHomeVisit(principal, appointment.id), ConflictException);
  assert.equal(events.length, 0, 'blocked arrival must not create a clinical event');
  assert.deepEqual(checks[0], { id: appointment.id, action: 'HOME_ARRIVAL' });
  allowed = true;
  await workflow.arriveHomeVisit(principal, appointment.id);
  assert.equal(events.at(-1).eventType, 'HOME_VISIT_ARRIVED');

  allowed = false;
  await assert.rejects(() => workflow.completeHomeVisit(principal, appointment.id, { formResponseId: 'form-1' }),
    ConflictException);
  assert.equal(events.length, 1, 'blocked first completion must not create an event');
  assert.equal(checks.at(-1).action, 'HOME_ARRIVAL');

  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v3';
  const n = checks.length;
  await workflow.arriveHomeVisit(principal, appointment.id);
  assert.equal(checks.length, n, 'V3 behavior must not be changed by a V4-only rollout flag');

  // Regression: appointment ownership changes after the first scoped lookup,
  // but before writing an event. The real workflow must reject the stale actor.
  process.env.CAREPOINT_DEPLOYMENT_TARGET = 'v4';
  allowed = true;
  reassigned = true;
  workflow.recordOnce = ProviderWorkflowService.prototype.recordOnce.bind(workflow);
  const beforeRace = events.length;
  await assert.rejects(() => workflow.arriveHomeVisit(principal, appointment.id),
    ConflictException, 'a reassigned home visit must not be started by its former provider');
  assert.equal(events.length, beforeRace, 'reassignment must not persist a stale clinical event');
});
