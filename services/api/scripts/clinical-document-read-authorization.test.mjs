// Provisional real-source behavioral gate. No DB, HTTP, secrets, or real PHI.
// TYPESCRIPT_PATH=/cached/typescript/lib/typescript.js node --test --test-concurrency=1 services/api/scripts/clinical-document-read-authorization.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const serviceFile = fileURLToPath(new URL('../src/modules/documents/documents.service.ts', import.meta.url));
const moduleFile = fileURLToPath(new URL('../src/modules/documents/documents.module.ts', import.meta.url));
function exception(status) { return class extends Error { getStatus() { return status; } }; }
const decorate = () => () => {};
const nest = { BadRequestException: exception(400), ConflictException: exception(409),
  ForbiddenException: exception(403), NotFoundException: exception(404), Injectable: decorate };
function loadTypeScript(filename, imports) {
  const result = ts.transpileModule(readFileSync(filename, 'utf8'), { fileName: filename,
    reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS, experimentalDecorators: true, emitDecoratorMetadata: false } });
  assert.deepEqual(result.diagnostics?.filter((d) => d.category === ts.DiagnosticCategory.Error), []);
  const mod = { exports: {} };
  const load = (name) => {
    if (!Object.hasOwn(imports, name)) throw new Error(`Unexpected runtime import: ${name}`);
    return imports[name];
  };
  vm.runInThisContext(`(function(require, module, exports) {\n${result.outputText}\n})`, { filename })(load, mod, mod.exports);
  return mod.exports;
}
const { DocumentsService } = loadTypeScript(serviceFile, { '@nestjs/common': nest, 'node:crypto': require('node:crypto') });
let metadata;
class StreamableFile { constructor(bytes, options) { this.bytes = bytes; this.options = options; } }
const imports = { '@nestjs/common': { ...nest, Body: decorate, Controller: decorate, Get: decorate,
  Header: decorate, Param: decorate, Post: decorate, Query: decorate, UsePipes: decorate, StreamableFile,
  Module: (value) => { metadata = value; return (target) => target; } },
  '../../security/api-security.module': { CurrentPrincipal: decorate, RequirePermissions: decorate } };
for (const match of readFileSync(moduleFile, 'utf8').matchAll(/import \{ ([\w]+) \} from "([^"]+)";/g)) {
  if (!Object.hasOwn(imports, match[2])) imports[match[2]] = { [match[1]]: class {} };
}
loadTypeScript(moduleFile, imports);
const Controller = metadata.controllers.find((type) => type.name === 'ClinicalDocumentsController');
assert.ok(Controller, 'Clinical document controller must be registered');

// Predicate evaluator exercises real Prisma query filters, never authorization doubles.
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
const epoch = Date.now(), day = 86_400_000;
const bytes = Buffer.from('Synthetic document content, not patient data');
const digest = createHash('sha256').update(bytes).digest('hex');
const appointment = (changes = {}) => ({ id: 'appointment-a', providerId: 'provider-a',
  patientId: 'patient-p', status: 'CONFIRMED', startsAt: new Date(epoch), ...changes });
const consent = (changes = {}) => ({ id: 'consent-p', providerId: 'provider-a', patientId: 'patient-p',
  scope: 'CLINICAL_DOCUMENT_READ', state: 'GRANTED', version: 'clinical-documents-v1',
  expiresAt: new Date(epoch + day), grantedAt: new Date(epoch - day), ...changes });
const document = (id, providerId, changes = {}) => ({ id, providerId, patientId: 'patient-p',
  encounterRef: 'synthetic-encounter', orderId: null, kind: 'LAB_REPORT', status: 'AVAILABLE',
  storageMode: 'ENCRYPTED_BLOB', storageProvider: 'SYNTHETIC', objectKey: 'synthetic-object',
  mediaType: 'text/plain', byteLength: bytes.length, contentDigest: digest,
  blobAlgorithm: 'AES-256-GCM', blobKeyId: 'synthetic-blob', blobWrappedKey: 'synthetic-wrapped', blobIv: 'synthetic-iv',
  metadataAlgorithm: 'AES-256-GCM', metadataKeyId: 'synthetic-metadata', metadataWrappedKey: 'synthetic-wrapped',
  metadataIv: 'synthetic-iv', metadataCiphertext: 'synthetic-metadata-ciphertext', releasedToPatient: false,
  releasedAt: null, removedAt: null, createdByAccountId: 'synthetic-author', createdAt: new Date(epoch),
  updatedAt: new Date(epoch), ...changes });
const report = (id, providerId, changes = {}) => ({ id, providerId, patientId: 'patient-p',
  encounterRef: 'synthetic-encounter', documentId: null, type: 'IMAGING', status: 'FINAL',
  algorithm: 'AES-256-GCM', keyId: 'synthetic-report', wrappedKey: 'synthetic-wrapped', iv: 'synthetic-iv',
  ciphertext: 'synthetic-report-ciphertext', payloadDigest: 'synthetic-report-digest',
  signatureAlgorithm: 'synthetic-algorithm', signatureKeyId: 'synthetic-signature-key', signature: 'synthetic-signature',
  finalizedAt: new Date(epoch), releasedAt: null, createdAt: new Date(epoch), updatedAt: new Date(epoch), ...changes });

function fixture({ role = 'DOCTOR', bootstrap = 'document', owner = false, appointments = [], consents = [],
  documentChanges = {}, reportChanges = {}, selfPatient = 'patient-p', providerStatus = 'ACTIVE' } = {}) {
  const principal = { accountId: role === 'PATIENT' ? 'patient-user' : 'provider-user', role };
  const targetDocument = document('document-b', owner ? 'provider-a' : 'provider-b', documentChanges);
  const targetReport = report('report-b', owner ? 'provider-a' : 'provider-b', reportChanges);
  const documents = [targetDocument, ...(bootstrap === 'document' ? [document('document-a', 'provider-a')] : [])];
  const reports = [targetReport, ...(['report', 'draft-report'].includes(bootstrap)
    ? [report('report-a', 'provider-a', { status: bootstrap === 'draft-report' ? 'DRAFT' : 'FINAL' })] : [])];
  const calls = { storage: 0, metadata: 0, payload: 0, verify: 0, present: [], audits: [], relationship: 0, consent: 0, own: 0 };
  const table = (rows) => ({
    findUnique: async ({ where }) => rows.find((row) => matches(row, where)) || null,
    findFirst: async ({ where }) => { calls.own++; return rows.find((row) => matches(row, where)) || null; },
    findMany: async ({ where }) => rows.filter((row) => matches(row, where)),
  });
  const prisma = {
    provider: { findUnique: async ({ where }) => where.userId === principal.accountId
      ? { id: 'provider-a', class: role, status: providerStatus } : null },
    patientProfile: { findUnique: async ({ where }) => where.id === 'patient-p' || where.userId === principal.accountId
      ? { id: where.id || selfPatient } : null },
    appointment: { findFirst: async ({ where }) => { calls.relationship++; return appointments.find((row) => matches(row, where)) || null; } },
    consent: { findFirst: async ({ where }) => { calls.consent++; return consents.filter((row) => matches(row, where)).sort((a, b) => b.grantedAt - a.grantedAt)[0] || null; } },
    clinicalDocument: table(documents), diagnosticReport: table(reports),
  };
  const service = new DocumentsService(prisma, { write: async (event) => { calls.audits.push(event); } },
    { get: async (key) => { assert.equal(key, 'synthetic-object'); calls.storage++; return 'synthetic-ciphertext'; } },
    { decryptBytes: async () => { calls.payload++; return bytes; }, decryptMetadata: async (envelope) => {
      calls.metadata++; return envelope.keyId === 'synthetic-report' ? { findings: 'Synthetic report' } : { fileName: 'synthetic.txt' };
    } },
    { verify: async () => { calls.verify++; return true; }, digest: () => 'synthetic-report-digest' }, {}, {}, {});
  for (const method of ['presentDocument', 'presentReport']) {
    const original = service[method].bind(service);
    service[method] = async (...args) => { calls.present.push(method); return original(...args); };
  }
  return { service, principal, calls, controller: new Controller(service, {}, {}), targetDocument, targetReport };
}
const read = (f, path) => path === 'report' ? f.service.getDiagnosticReport(f.principal, 'report-b')
  : path === 'download' ? f.controller.download(f.principal, 'document-b')
  : f.service.documentContent(f.principal, 'document-b');
async function denied(f, path) {
  let error, result;
  try { result = await read(f, path); } catch (caught) { error = caught; }
  assert.equal(error?.getStatus?.(), 403,
    `Cross-author ${path} must deny, not return ${result?.accessBasis || (result instanceof StreamableFile ? 'downloadable bytes' : String(result))}; observed storage=${f.calls.storage}, metadata=${f.calls.metadata}, payload=${f.calls.payload}`);
  assert.equal(f.calls.storage, 0, 'Denial must precede blob fetch');
  assert.equal(f.calls.metadata + f.calls.payload, 0, 'Denial must precede metadata/payload decryption');
  assert.equal(f.calls.verify, 0, 'Denial must precede report integrity processing');
  assert.deepEqual(f.calls.present, [], 'Denial must precede presentation');
  // Report detail currently emits no audit; do not invent one in this targeted fix.
  assert.deepEqual(f.calls.audits, path === 'report' ? [] : [{ actorId: f.principal.accountId,
    action: 'CLINICAL_DOCUMENT_READ_DENIED', objectType: 'CLINICAL_DOCUMENT', objectId: 'document-b',
    purpose: 'TREATMENT', result: 'DENIED' }]);
}
async function admitted(f, path, basis) {
  const result = await read(f, path);
  if (path === 'download') {
    assert.ok(result instanceof StreamableFile);
    assert.deepEqual(result.bytes, bytes);
    assert.equal(result.options.type, 'text/plain');
  } else {
    assert.equal(result.accessBasis, basis);
    assert.equal(result.id, path === 'report' ? 'report-b' : 'document-b');
    if (path === 'report') assert.deepEqual(result.data, { findings: 'Synthetic report' });
    else assert.equal(result.contentBase64, bytes.toString('base64'));
  }
  assert.equal(f.calls.metadata, 1);
  assert.equal(f.calls.present.length, 1);
  assert.deepEqual(f.calls.audits, path === 'report' ? [] : [{ actorId: f.principal.accountId,
    action: 'CLINICAL_DOCUMENT_CONTENT_READ', objectType: 'CLINICAL_DOCUMENT', objectId: 'document-b',
    purpose: basis === 'PATIENT_SELF' ? 'PATIENT_ACCESS' : 'TREATMENT', result: 'SUCCESS',
    metadata: { basis, byteLength: bytes.length } }]);
}

for (const role of ['DOCTOR', 'OTHER_PROVIDER']) {
  for (const bootstrap of ['document', 'report', 'draft-report']) {
    for (const path of ['report', 'content', 'download']) {
      test(`${role}: unrelated own ${bootstrap} must not authorize B's ${path}`, async () => {
        await denied(fixture({ role, bootstrap }), path);
      });
    }
    test(`${role}: ${bootstrap} preserves shared helper and own-only lists`, async () => {
      const f = fixture({ role, bootstrap });
      assert.equal(await f.service.providerPatientAccessBasis('provider-a', 'patient-p'), 'OWN_AUTHORSHIP');
      const docs = await f.service.providerPatientDocuments(f.principal, 'patient-p');
      const reports = await f.service.providerPatientDiagnosticReports(f.principal, 'patient-p');
      assert.equal(docs.accessBasis, 'OWN_AUTHORSHIP');
      assert.equal(reports.accessBasis, 'OWN_AUTHORSHIP');
      assert.deepEqual(docs.items.map((row) => row.id), bootstrap === 'document' ? ['document-a'] : []);
      assert.deepEqual(reports.items.map((row) => row.id), bootstrap === 'document' ? [] : ['report-a']);
    });
  }
  for (const path of ['report', 'content', 'download']) {
    test(`${role}: direct author retains ${path} without relationship queries`, async () => {
      const f = fixture({ role, owner: true, bootstrap: null });
      await admitted(f, path, 'OWN_AUTHORSHIP');
      assert.equal(f.calls.relationship + f.calls.consent + f.calls.own, 0);
    });
    for (const status of ['CONFIRMED', 'COMPLETED']) test(`${role}: ${status} encounter retains ${path}`, async () => {
      await admitted(fixture({ role, appointments: [appointment({ status })] }), path, 'TREATMENT_RELATIONSHIP');
    });
    for (const providerId of ['provider-a', null]) test(`${role}: valid consent ${providerId} retains ${path}`, async () => {
      await admitted(fixture({ role, consents: [consent({ providerId })] }), path, 'PATIENT_CONSENT');
    });
    for (const [name, changes] of [
      ['expired', { expiresAt: new Date(epoch - day) }], ['revoked', { state: 'REVOKED' }],
      ['wrong-version', { version: 'clinical-documents-v0' }], ['wrong-provider', { providerId: 'provider-c' }],
      ['wrong-patient', { patientId: 'patient-q' }], ['wrong-scope', { scope: 'CLINICAL_ORDER_READ' }],
    ]) test(`${role}: ${name} consent cannot bootstrap ${path}`, async () => {
      await denied(fixture({ role, consents: [consent(changes)] }), path);
    });
    for (const [name, changes] of [
      ['pending', { status: 'PENDING' }], ['cancelled', { status: 'CANCELLED' }],
      ['old', { startsAt: new Date(epoch - 366 * day) }], ['future', { startsAt: new Date(epoch + 31 * day) }],
      ['wrong-provider', { providerId: 'provider-c' }], ['wrong-patient', { patientId: 'patient-q' }],
    ]) test(`${role}: ${name} appointment cannot bootstrap ${path}`, async () => {
      await denied(fixture({ role, appointments: [appointment(changes)] }), path);
    });
    test(`${role}: no entitlement denies ${path}`, async () => { await denied(fixture({ role, bootstrap: null }), path); });
  }
  test(`${role}: own DRAFT report remains readable`, async () => {
    await admitted(fixture({ role, owner: true, reportChanges: { status: 'DRAFT' } }), 'report', 'OWN_AUTHORSHIP');
  });
  for (const entitlement of ['consent', 'appointment']) test(`${role}: nonauthor DRAFT denies despite ${entitlement}`, async () => {
    await denied(fixture({ role, reportChanges: { status: 'DRAFT' },
      consents: entitlement === 'consent' ? [consent()] : [],
      appointments: entitlement === 'appointment' ? [appointment()] : [] }), 'report');
  });
  test(`${role}: unavailable own document denied`, async () => {
    await denied(fixture({ role, owner: true, documentChanges: { status: 'REMOVED' } }), 'content');
  });
}
for (const path of ['content', 'download']) {
  test(`patient: released document permits ${path}`, async () => {
    await admitted(fixture({ role: 'PATIENT', documentChanges: { releasedToPatient: true } }), path, 'PATIENT_SELF');
  });
  test(`patient: unreleased document denies ${path}`, async () => { await denied(fixture({ role: 'PATIENT' }), path); });
  test(`patient: another patient's released document denies ${path}`, async () => {
    await denied(fixture({ role: 'PATIENT', selfPatient: 'patient-q', documentChanges: { releasedToPatient: true } }), path);
  });
}
test('patient: RELEASED report permits self access', async () => {
  await admitted(fixture({ role: 'PATIENT', reportChanges: { status: 'RELEASED' } }), 'report', 'PATIENT_SELF');
});
for (const status of ['DRAFT', 'FINAL']) test(`patient: ${status} report denies`, async () => {
  await denied(fixture({ role: 'PATIENT', reportChanges: { status } }), 'report');
});
test('patient: another patient RELEASED report denies', async () => {
  await denied(fixture({ role: 'PATIENT', selfPatient: 'patient-q', reportChanges: { status: 'RELEASED' } }), 'report');
});
