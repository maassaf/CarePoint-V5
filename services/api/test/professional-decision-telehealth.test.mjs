import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const { ConflictException } = require('@nestjs/common');

test('telehealth panel and token issuance always use fresh professional care-start clearance', async (t) => {
  const previousLoader = require.extensions['.ts'];
  const previousLoad = Module._load;
  require.extensions['.ts'] = (module, filename) => {
    const transpiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        experimentalDecorators: true, emitDecoratorMetadata: true },
    });
    module._compile(transpiled.outputText, filename);
  };
  Module._load = function (request, parent, isMain) {
    if (parent?.filename.endsWith('telehealth.service.ts') && [
      '../../infrastructure/prisma/prisma.module', '../../infrastructure/audit/audit.service',
      './telehealth-envelope.service', './telehealth-provider.service',
      './telehealth-financial-clearance.engine',
      '../scheduling/care-start-eligibility.service',
    ].includes(request)) {
      const key = request.split('/').at(-1).replace('.service', '').replace('.module', '');
      return {
        PrismaService: class {}, DatabaseAuditService: class {},
        TelehealthEnvelopeService: class {}, TelehealthProviderService: class {},
        CareStartEligibilityService: class {},
        decideTelehealthFinancialClearance: () => ({ cleared: true, reason: 'CLEARED' }),
        [key]: class {},
      };
    }
    return previousLoad.apply(this, arguments);
  };
  t.after(() => { Module._load = previousLoad; require.extensions['.ts'] = previousLoader; });

  const path = fileURLToPath(new URL('../src/modules/telehealth/telehealth.service.ts', import.meta.url));
  const { TelehealthService } = require(path);
  const appointment = { id: 'appt-video-1', status: 'CONFIRMED', modality: 'TELEMEDICINE',
    startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 1800000) };
  const session = { id: 'session-1', appointmentId: appointment.id, status: 'READY',
    consentId: 'stored-consent-1', consentVersion: 'telemedicine-v1',
    patientReadyAt: new Date(), providerReadyAt: new Date(), roomName: 'room-1',
    e2eeVersion: 1, e2eeAlgorithm: 'AES-256-GCM' };
  const principal = { accountId: 'patient-1', role: 'PATIENT' };
  const calls = [];
  let allowed = false;
  let issueCount = 0;
  const gate = {
    async evaluate(id, action) { calls.push({ type: 'read', id, action });
      return { appointmentId: id, allowed, reason: allowed ? 'CLEARED' : 'PROFESSIONAL_ACCEPTANCE_PENDING' }; },
    async assertCanStartCare(id, action) { calls.push({ type: 'issue', id, action });
      if (!allowed) throw new ConflictException('PROFESSIONAL_ACCEPTANCE_PENDING');
      return { appointmentId: id, allowed: true, reason: 'CLEARED' }; },
  };
  const db = {};
  const audit = { write: async () => {} };
  const envelope = { decryptSessionKey: async () => 'safe-test-key' };
  const provider = { async issueJoinToken() { issueCount++;
    return { serverUrl: 'wss://example.invalid', participantToken: 'fake-only', expiresAt: new Date(Date.now() + 300000) }; } };
  const svc = new TelehealthService(db, audit, envelope, provider, gate);
  svc.requireParticipant = async () => appointment;
  svc.assertJoinWindow = () => {};
  svc.ensureSession = async () => session;
  svc.financialClearance = async () => ({ cleared: true, reason: 'CLEARED' });

  const initialPanel = await svc.view(appointment, session, principal);
  assert.equal(initialPanel.canJoin, false, 'paid appointment with a pending professional decision cannot join');
  await assert.rejects(() => svc.join(principal, appointment.id),
    (error) => error instanceof ConflictException && error.message.includes('PROFESSIONAL_ACCEPTANCE_PENDING'));
  assert.equal(issueCount, 0, 'a blocked request never reaches the token provider');

  allowed = true;
  const acceptedPanel = await svc.view(appointment, session, principal);
  assert.equal(acceptedPanel.canJoin, true);
  allowed = false;
  await assert.rejects(() => svc.join(principal, appointment.id), ConflictException,
    'a decision revoked after panel rendering must be checked again at issuance');
  assert.equal(issueCount, 0);

  allowed = true;
  const joined = await svc.join(principal, appointment.id);
  assert.equal(joined.participantToken, 'fake-only');
  assert.equal(issueCount, 1);
  assert.deepEqual(calls.filter(c => c.type === 'issue').map(c => c.action),
    ['VIDEO_JOIN', 'VIDEO_JOIN', 'VIDEO_JOIN']);
});
