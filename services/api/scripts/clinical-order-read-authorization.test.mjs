// Source-level behavioral gate; no database, HTTP, secrets, or real patient data.
// Use project TypeScript by default, or an explicitly selected cached compiler:
// TYPESCRIPT_PATH=/path/to/typescript/lib/typescript.js node --test --test-concurrency=1 scripts/clinical-order-read-authorization.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const serviceFile = fileURLToPath(new URL('../src/modules/orders/orders.service.ts', import.meta.url));
const moduleFile = fileURLToPath(new URL('../src/modules/orders/orders.module.ts', import.meta.url));

function httpException(status) {
  return class extends Error { getStatus() { return status; } };
}
const nest = {
  BadRequestException: httpException(400), ConflictException: httpException(409),
  ForbiddenException: httpException(403), NotFoundException: httpException(404),
  Injectable: () => (value) => value,
};
function loadTypeScript(filename, imports) {
  const result = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      experimentalDecorators: true, emitDecoratorMetadata: false },
  });
  assert.deepEqual(result.diagnostics?.filter((d) => d.category === ts.DiagnosticCategory.Error), []);
  const mod = { exports: {} };
  const load = (name) => {
    if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected runtime import: ${name}`);
    return imports[name];
  };
  vm.runInThisContext(`(function(require, module, exports) {\n${result.outputText}\n})`, { filename })(load, mod, mod.exports);
  return mod.exports;
}
const { OrdersService } = loadTypeScript(serviceFile, { '@nestjs/common': nest });

// Tiny Prisma predicate evaluator, not an authorization decision double. Missing
// production where-filters admit the deliberately invalid rows and fail the tests.
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return value.every((part) => matches(row, part));
    if (key === 'OR') return value.some((part) => matches(row, part));
    const actual = row[key];
    if (value === null || typeof value !== 'object' || value instanceof Date) return actual === value;
    return Object.entries(value).every(([op, bound]) => {
      if (op === 'in') return bound.includes(actual);
      if (op === 'gte') return actual !== null && actual >= bound;
      if (op === 'lte') return actual !== null && actual <= bound;
      if (op === 'gt') return actual !== null && actual > bound;
      throw new Error(`Unsupported predicate: ${op}`);
    });
  });
}
const epoch = Date.now();
const day = 86_400_000;
const appointment = (changes = {}) => ({ id: 'appointment-a', providerId: 'provider-a', patientId: 'patient-p',
  status: 'CONFIRMED', startsAt: new Date(epoch), ...changes });
const consent = (changes = {}) => ({ id: 'consent-p', providerId: 'provider-a', patientId: 'patient-p',
  scope: 'CLINICAL_ORDER_READ', state: 'GRANTED', version: 'clinical-orders-v1',
  expiresAt: new Date(epoch + day), grantedAt: new Date(epoch - day), ...changes });
const clinicalOrder = (id, providerId) => ({ id, providerId, patientId: 'patient-p',
  encounterRef: 'synthetic-encounter', type: 'PRESCRIPTION', status: 'SIGNED',
  algorithm: 'AES-256-GCM', keyId: 'synthetic-key', wrappedKey: 'synthetic-wrapped',
  iv: 'synthetic-iv', ciphertext: 'synthetic-ciphertext', payloadDigest: 'synthetic-digest',
  signatureAlgorithm: 'synthetic-signature-algorithm', signatureKeyId: 'synthetic-signature-key',
  signature: 'synthetic-signature', signedAt: new Date(epoch), cancelledAt: null,
  completedAt: null, createdAt: new Date(epoch), labResult: null });

function fixture({ role = 'DOCTOR', targetProvider = 'provider-b', patientId = 'patient-p',
  appointments = [], consents = [], ownOther = true } = {}) {
  const principal = { accountId: role === 'PATIENT' ? 'patient-user' : 'provider-user', role };
  const target = clinicalOrder('order-b', targetProvider);
  const rows = [target, ...(ownOther ? [clinicalOrder('order-a', 'provider-a')] : [])];
  const calls = { ownLookup: 0, relationship: 0, consent: 0, decrypt: 0, verify: 0, present: [], audits: [] };
  const prisma = {
    provider: { findUnique: async ({ where }) => where.userId === principal.accountId
      ? { id: 'provider-a', class: role, status: 'ACTIVE', otherProviderProfile: null } : null },
    patientProfile: { findUnique: async ({ where }) => (where.id === patientId || where.userId === principal.accountId) ? { id: patientId } : null },
    appointment: { findFirst: async ({ where }) => { calls.relationship++; return appointments.find((row) => matches(row, where)) || null; } },
    consent: { findFirst: async ({ where }) => { calls.consent++; return consents.filter((row) => matches(row, where)).sort((a, b) => b.grantedAt - a.grantedAt)[0] || null; } },
    clinicalOrder: {
      findUnique: async ({ where }) => rows.find((row) => matches(row, where)) || null,
      findFirst: async ({ where }) => { calls.ownLookup++; return rows.find((row) => matches(row, where)) || null; },
      findMany: async ({ where }) => rows.filter((row) => matches(row, where)),
    },
  };
  const service = new OrdersService(prisma, { write: async (event) => { calls.audits.push(event); } },
    { decrypt: async () => { calls.decrypt++; return { syntheticClinicalContent: true }; } },
    { verify: async () => { calls.verify++; return true; } }, {});
  const present = service.presentOrder.bind(service);
  service.presentOrder = async (...args) => { calls.present.push(args); return present(...args); };
  return { service, principal, target, calls };
}
async function denied(f) {
  let error, result;
  try { result = await f.service.getOrder(f.principal, 'order-b'); } catch (caught) { error = caught; }
  assert.equal(error?.getStatus?.(), 403, `Non-author read must deny, not return ${result?.accessBasis}`);
  assert.equal(f.calls.present.length, 0, 'Denied reads must not present clinical content');
  assert.equal(f.calls.decrypt, 0, 'Denied reads must not decrypt clinical content');
  assert.equal(f.calls.verify, 0, 'Denied reads must not enter presentation/integrity processing');
  assert.deepEqual(f.calls.audits, [{ actorId: f.principal.accountId, action: 'CLINICAL_ORDER_READ_DENIED',
    objectType: 'CLINICAL_ORDER', objectId: 'order-b', purpose: 'TREATMENT', result: 'DENIED' }]);
}
async function admitted(f, basis, patientView = false) {
  const result = await f.service.getOrder(f.principal, 'order-b');
  assert.equal(result.id, 'order-b');
  assert.equal(result.accessBasis, basis);
  assert.deepEqual(result.data, { syntheticClinicalContent: true });
  assert.equal(f.calls.present.length, 1);
  assert.equal(f.calls.present[0][2], patientView);
  assert.equal(f.calls.decrypt, 1);
  assert.deepEqual(f.calls.audits, [{ actorId: f.principal.accountId, action: 'CLINICAL_ORDER_READ',
    objectType: 'CLINICAL_ORDER', objectId: 'order-b', purpose: patientView ? 'PATIENT_ACCESS' : 'TREATMENT',
    result: 'SUCCESS', metadata: { basis } }]);
}

for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
  test(`${role}: another order for the same patient cannot authorize target read`, async () => {
    const f = fixture({ role });
    await denied(f);
    assert.equal(f.calls.ownLookup, 0, 'Target read must skip patient-wide authorship discovery');
  });
  test(`${role}: direct target author retains own access without relationship queries`, async () => {
    const f = fixture({ role, targetProvider: 'provider-a' });
    await admitted(f, 'OWN_AUTHORSHIP');
    assert.equal(f.calls.ownLookup + f.calls.relationship + f.calls.consent, 0);
  });
  for (const status of ['CONFIRMED', 'COMPLETED']) {
    test(`${role}: ${status} in-window encounter authorizes target read`, async () => {
      const f = fixture({ role, appointments: [appointment({ status })] });
      await admitted(f, 'TREATMENT_RELATIONSHIP');
      assert.equal(f.calls.ownLookup, 0);
    });
  }
  for (const providerId of ['provider-a', null]) {
    test(`${role}: valid ${providerId === null ? 'patient-wide' : 'provider-specific'} consent authorizes target read`, async () => {
      const f = fixture({ role, consents: [consent({ providerId })] });
      await admitted(f, 'PATIENT_CONSENT');
      assert.equal(f.calls.ownLookup, 0);
    });
  }
  for (const [name, changes] of [
    ['expired', { expiresAt: new Date(epoch - day) }], ['revoked', { state: 'REVOKED' }],
    ['mismatched version', { version: 'clinical-orders-v0' }], ['wrong provider', { providerId: 'provider-c' }],
    ['wrong patient', { patientId: 'patient-q' }], ['wrong scope', { scope: 'OTHER_SCOPE' }],
  ]) {
    test(`${role}: ${name} consent cannot bootstrap access via another order`, async () => {
      await denied(fixture({ role, consents: [consent(changes)] }));
    });
  }
  for (const [name, changes] of [
    ['pending', { status: 'PENDING' }], ['cancelled', { status: 'CANCELLED' }],
    ['too old', { startsAt: new Date(epoch - 366 * day) }], ['too far ahead', { startsAt: new Date(epoch + 31 * day) }],
    ['wrong provider', { providerId: 'provider-c' }], ['wrong patient', { patientId: 'patient-q' }],
  ]) {
    test(`${role}: ${name} appointment cannot bootstrap access via another order`, async () => {
      await denied(fixture({ role, appointments: [appointment(changes)] }));
    });
  }
  test(`${role}: default shared helper and list retain own-authorship-only results`, async () => {
    const f = fixture({ role });
    assert.equal(await f.service.providerPatientAccessBasis('provider-a', 'patient-p'), 'OWN_AUTHORSHIP');
    const result = await f.service.providerPatientOrders(f.principal, 'patient-p');
    assert.equal(result.accessBasis, 'OWN_AUTHORSHIP');
    assert.deepEqual(result.items.map((item) => item.id), ['order-a']);
  });
}
test('patient self-access keeps patient view and success audit', async () => {
  await admitted(fixture({ role: 'PATIENT' }), 'PATIENT_SELF', true);
});
test('patient cannot read another patient order', async () => {
  await denied(fixture({ role: 'PATIENT', patientId: 'patient-q' }));
});
test('disabled shared helper rejects broad authorship and does not query other orders', async () => {
  const f = fixture();
  assert.equal(await f.service.providerPatientAccessBasis('provider-a', 'patient-p', false), null);
  assert.equal(f.calls.ownLookup, 0);
  assert.equal(await f.service.orderAccessBasis(f.principal, f.target), null);
});

test('registered clinical-orders GET controller delegates denial to real service', async () => {
  let metadata;
  const decorate = () => () => {};
  const controllerNest = { ...nest, Body: decorate, Controller: decorate, Get: decorate, Param: decorate, Post: decorate,
    Module: (value) => { metadata = value; return (target) => target; } };
  const imports = { '@nestjs/common': controllerNest,
    '../../security/api-security.module': { CurrentPrincipal: decorate, RequirePermissions: decorate } };
  // Other module registrations are inert collaborators; no application boot or I/O.
  const source = readFileSync(moduleFile, 'utf8');
  for (const match of source.matchAll(/import \{ ([\w]+) \} from "([^"]+)";/g)) {
    if (!Object.hasOwn(imports, match[2])) imports[match[2]] = { [match[1]]: class {} };
  }
  loadTypeScript(moduleFile, imports);
  const Controller = metadata.controllers.find((type) => type.name === 'OrdersController');
  assert.ok(Controller, 'Clinical-order controller must be registered');
  const f = fixture();
  const controller = new Controller(f.service, {}, {});
  await assert.rejects(controller.get(f.principal, 'order-b'), (error) => error.getStatus() === 403);
  assert.equal(f.calls.decrypt, 0);
  assert.equal(f.calls.audits[0].result, 'DENIED');
});
