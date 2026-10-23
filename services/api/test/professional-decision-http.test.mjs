import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// This is a real local HTTP/Nest adapter test, with authorization and DB
// collaborators intentionally replaced by deterministic isolated doubles.
// Full real persistence is separately exercised in postgres.integration.mjs.
const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const { Module: NestModule, UnauthorizedException, ForbiddenException, ConflictException, SetMetadata, createParamDecorator } = require('@nestjs/common');
const { NestFactory, Reflector } = require('@nestjs/core');
const oldLoad = Module._load;
const oldTs = require.extensions['.ts'];

class MockDecisionService {
  constructor() { this.events = new Map(); this.calls = []; }
  async decideAppointment(appointmentId, actor, input) {
    this.calls.push({ appointmentId, actor, input });
    if (appointmentId !== 'a0000000-0000-4000-8000-000000000001') throw new ForbiddenException();
    if (actor.accountId !== 'doctor-1' || actor.role !== 'DOCTOR') throw new ForbiddenException();
    const original = this.events.get(appointmentId);
    if (original) {
      if (original.input.decision !== input.decision || original.input.reason !== input.reason
          || original.input.idempotencyKey !== input.idempotencyKey) throw new ConflictException('DECISION_CONFLICT');
      return { ...original.response, replayed: true };
    }
    const response = {
      appointmentId, appointmentStatus: input.decision === 'DECLINED' ? 'CANCELLED' : 'CONFIRMED',
      professionalDecisionStatus: input.decision, decisionEventId: 'event-1',
      decidedAt: '2026-10-23T13:00:00Z', decidedBy: actor.accountId,
      compensationJobs: 0, replayed: false,
    };
    this.events.set(appointmentId, { input, response });
    return response;
  }
}

class MockDecisionReadService {
  async decisionReadback() {
    return { financialClearance: { cleared: true, reason: 'CLEARED' }, compensationStatus: null };
  }
}

class MockClinicCareStartService {
  constructor() { this.calls = []; }
  async start(principal, appointmentId, body) {
    this.calls.push({ principal, appointmentId, body });
    if (body?.attendanceConfirmed !== true) throw new ConflictException('PATIENT_PRESENCE_REQUIRED');
    return { appointmentId, replayed: false, workflowEvent: { eventType: 'CLINIC_STARTED' } };
  }
}

test('POST provider decision HTTP route enforces auth, DTO, idempotent replay and conflicting retry', async (t) => {
  require.extensions['.ts'] = (module, filename) => {
    const source = readFileSync(filename, 'utf8');
    const compiled = ts.transpileModule(source, { fileName: filename, compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      experimentalDecorators: true, emitDecoratorMetadata: true,
    } });
    module._compile(compiled.outputText, filename);
  };
  Module._load = function (request, parent, isMain) {
    if (request === '../../security/api-security.module' && parent?.filename.endsWith('professional-decision.controller.ts')) {
      return {
        RequirePermissions: (...permissions) => SetMetadata('carepoint:required-permissions', permissions),
        CurrentPrincipal: createParamDecorator((_data, context) => context.switchToHttp().getRequest().principal),
      };
    }
    if (request === './professional-decision.service' && parent?.filename.endsWith('professional-decision.controller.ts')) {
      return { ProfessionalDecisionService: MockDecisionService };
    }
    if (request === './professional-decision-read.service' && parent?.filename.endsWith('professional-decision.controller.ts')) {
      return { ProfessionalDecisionReadService: MockDecisionReadService };
    }
    if (request === './clinic-care-start.service' && parent?.filename.endsWith('professional-decision.controller.ts')) {
      return { ClinicCareStartService: MockClinicCareStartService };
    }
    return oldLoad.apply(this, arguments);
  };

  const controllerPath = fileURLToPath(new URL('../src/modules/scheduling/professional-decision.controller.ts', import.meta.url));
  const { ProfessionalDecisionController } = require(controllerPath);
  const db = new MockDecisionService();
  const clinic = new MockClinicCareStartService();
  class FixtureModule {}
  NestModule({ controllers: [ProfessionalDecisionController], providers: [
    { provide: MockDecisionService, useValue: db },
    { provide: MockDecisionReadService, useValue: new MockDecisionReadService() },
    { provide: MockClinicCareStartService, useValue: clinic },
  ] })(FixtureModule);
  const app = await NestFactory.create(FixtureModule, { logger: false });
  const reflector = app.get(Reflector);
  app.setGlobalPrefix('api/v1');
  app.useGlobalGuards({ canActivate: (context) => {
    const req = context.switchToHttp().getRequest();
    const bearer = req.headers.authorization;
    if (!bearer?.startsWith('Bearer ')) throw new UnauthorizedException();
    const token = bearer.slice(7);
    const actor = token === 'doctor-token' ? { accountId: 'doctor-1', role: 'DOCTOR' }
      : token === 'patient-token' ? { accountId: 'patient-1', role: 'PATIENT' } : null;
    if (!actor) throw new UnauthorizedException();
    const permissions = reflector.getAllAndOverride('carepoint:required-permissions', [context.getHandler(), context.getClass()]);
    if (!permissions?.includes('PROVIDER_MANAGE_AVAILABILITY') || actor.role !== 'DOCTOR') throw new ForbiddenException();
    req.principal = actor;
    return true;
  } });
  await app.listen(0, '127.0.0.1');
  t.after(async () => { await app.close(); Module._load = oldLoad; require.extensions['.ts'] = oldTs; });
  const url = `http://127.0.0.1:${app.getHttpServer().address().port}/api/v1/provider/appointments/a0000000-0000-4000-8000-000000000001/decision`;
  const call = async (body, token = 'doctor-token') => {
    const response = await fetch(url, { method: 'POST', headers: {
      'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}),
    }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const accept = { decision: 'ACCEPTED', idempotencyKey: 'http-accept-0001' };
  assert.equal((await call(accept, null)).status, 401);
  assert.equal((await call(accept, 'patient-token')).status, 403);
  assert.equal((await call({ ...accept, providerId: 'someone-else' })).status, 400);
  assert.equal((await call({ decision: 'DECLINED', idempotencyKey: 'http-decline-0001' })).status, 400);
  const first = await call(accept);
  assert.equal(first.status, 200);
  assert.equal(first.body.professionalDecisionStatus, 'ACCEPTED');
  assert.deepEqual(first.body.financialClearance, { cleared: true, reason: 'CLEARED' });
  assert.equal(first.body.compensationStatus, null);
  assert.equal(first.body.replayed, false);
  const replay = await call(accept);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.decisionEventId, first.body.decisionEventId);
  assert.equal(replay.body.replayed, true);
  assert.equal((await call({ decision: 'DECLINED', reason: 'Unavailable', idempotencyKey: 'http-decline-0001' })).status, 409);
  assert.equal(db.calls.length, 3, 'unauthenticated and malformed traffic never reaches domain service');

  const clinicUrl = url.replace('/decision', '/clinic-start');
  const clinicCall = async (token, body) => {
    const response = await fetch(clinicUrl, { method: 'POST', headers: {
      'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}),
    }, body: JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const attend = { attendanceConfirmed: true, idempotencyKey: 'clinic-http-001' };
  assert.equal((await clinicCall(null, attend)).status, 401);
  assert.equal((await clinicCall('patient-token', attend)).status, 403);
  const clinicStarted = await clinicCall('doctor-token', attend);
  assert.equal(clinicStarted.status, 200);
  assert.equal(clinicStarted.body.workflowEvent.eventType, 'CLINIC_STARTED');
  assert.equal(clinic.calls.length, 1, 'the authorized clinic route reaches its domain service exactly once');
});
