// Synthetic source-level behavioral gate for lab-result writes; no DB/HTTP/secrets.
// Uses the production OrdersService methods; checks durable mutation predicates.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import test from 'node:test';
const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const filename = fileURLToPath(new URL('../src/modules/orders/orders.service.ts', import.meta.url));
const HttpError = (status) => class extends Error { getStatus() { return status; } };
const nest = { BadRequestException: HttpError(400), ConflictException: HttpError(409),
  ForbiddenException: HttpError(403), NotFoundException: HttpError(404), Injectable: () => (v) => v };
const compiled = ts.transpileModule(readFileSync(filename, 'utf8'), {
  fileName: filename, reportDiagnostics: true, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    experimentalDecorators: true, emitDecoratorMetadata: false,
  },
});
assert.deepEqual(compiled.diagnostics?.filter(x => x.category === ts.DiagnosticCategory.Error), []);
const mod = { exports: {} };
vm.runInThisContext(`(function(require,module,exports){\n${compiled.outputText}\n})`, {filename})(
  (id) => { if (id === '@nestjs/common') return nest; throw Error('Unexpected import ' + id); }, mod, mod.exports,
);
const { OrdersService } = mod.exports;
const validInput = { observations: [{ display: 'Synthetic hemoglobin', value: 14.2, unit: 'g/dL' }] };
function fixture({ role = 'OTHER_PROVIDER', own = false, related = false, hasOtherOrder = false,
  existing = false, external = false, capability = true } = {}) {
  const principal = { role, accountId: 'actor-account', sessionId: 'synthetic-session' };
  const actorId = own ? 'target-order-provider' : 'unrelated-lab-provider';
  const provider = {
    id: actorId, userId: principal.accountId, class: role, status: 'ACTIVE',
    otherProviderProfile: role === 'OTHER_PROVIDER' ? { category: { capabilities: {
      clinicalOrderCapabilities: capability ? ['LAB_RESULT_ENTRY', 'LAB_RESULT_VALIDATE'] : [],
    } } } : null,
  };
  let row = existing ? { id: 'lab-result', orderId: 'target-lab-order', status: 'ENTERED',
    algorithm: 'AES-256-GCM', keyId: 'synthetic-key', wrappedKey: 'synthetic-wrapped',
    iv: 'synthetic-iv', ciphertext: 'synthetic-ciphertext', payloadDigest: 'synthetic-digest' } : null;
  const order = { id: 'target-lab-order', providerId: 'target-order-provider', patientId: 'patient-a',
    encounterRef: 'target-appointment', type: 'LABORATORY', status: 'SIGNED',
    get labResult() { return row; } };
  const mutations = [];
  const lookups = [];
  const audits = [];
  const prisma = {
    $transaction: async (callback) => callback(prisma),
    $queryRaw: async () => [{ id: order.id }],
    clinicalOrderLabDelegation: { findUnique: async () => null },
    provider: { findUnique: async (query) => { lookups.push({ model: 'provider', query }); return provider; } },
    clinicalOrder: { findUnique: async ({ where }) => { lookups.push({ model: 'clinicalOrder', where }); return where.id === order.id ? order : null; },
      findFirst: async () => hasOtherOrder ? { id: 'unrelated-authored-order' } : null },
    appointment: { findFirst: async () => related ? { id: 'unrelated-appointment' } : null },
    consent: { findFirst: async () => null },
    laboratoryResult: {
      create: async ({data}) => { mutations.push({ op:'create', data }); row={ id:'lab-result', ...data}; return row; },
      update: async ({where,data}) => { mutations.push({ op:'update', where,data }); Object.assign(row,data); return row; },
      updateMany: async ({where,data}) => { if (!row || row.status !== where.status) return { count: 0 }; mutations.push({ op:'update', where,data }); Object.assign(row,data); return { count: 1 }; },
    },
  };
  const audit = { write: async (e) => audits.push(e), writeClinicalInTransaction: async (_tx,e) => audits.push(e) };
  const envelope = { encrypt: async () => ({ algorithm: 'AES-256-GCM', keyId: 'synthetic-key',
    wrappedKey: 'synthetic-wrapped', iv:'synthetic-iv', ciphertext:'synthetic-ciphertext' }) };
  const attestation = { digest: () => 'synthetic-digest', attest: async () => ({
    payloadDigest:'synthetic-digest', algorithm:'synthetic-algorithm', keyId:'synthetic-signing-key',
    signature:'synthetic-signature', signedAt:new Date('2026-11-11T00:00:00Z'),
  }) };
  const service = new OrdersService(prisma, audit, envelope, attestation, {});
  // Avoid presentation/decryption after the mutation. A denied post-write read must
  // never conceal or roll back an unauthorized database write.
  service.getOrder = async () => {
    if (!own) throw new nest.ForbiddenException('Synthetic read gate denies unrelated order');
    return { id: order.id, labResult: row };
  };
  return {service, principal, order, mutations, audits, lookups, getResult:()=>row,
    source: external ? { sourceSystem:'synthetic-lab', externalResultId:'synthetic-result', externalOrderId:'synthetic-order' } : undefined};
}
async function rejectedBeforeMutation(f, action) {
  let error;
  try { await action(); } catch(e) { error=e; }
  assert.equal(error?.getStatus?.(), 403, `Expected authorization denial, got ${String(error)}`);
  assert.deepEqual(f.mutations, [], 'Denied action must not mutate synthetic DB before rejection');
  assert.equal(f.audits.filter(a=>a.result==='SUCCESS').length, 0, 'Denied action must not audit success');
}
const cases = [
  { label:'unrelated patient', related:false, hasOtherOrder:false },
  { label:'same patient unrelated appointment', related:true, hasOtherOrder:false },
  { label:'same patient another authored order', related:false, hasOtherOrder:true },
];
for (const role of ['OTHER_PROVIDER', 'DOCTOR']) {
  for (const c of cases) {
    test(`${role}: entry denies ${c.label} before INSERT`, async () => {
      const f=fixture({role,...c});
      await rejectedBeforeMutation(f, ()=>f.service.enterLabResult(f.principal, f.order.id, validInput));
      assert.equal(f.getResult(), null, 'No result should persist for unauthorized entry');
    });
    test(`${role}: validation denies ${c.label} before UPDATE`, async () => {
      const f=fixture({role,...c,existing:true});
      await rejectedBeforeMutation(f, ()=>f.service.validateLabResult(f.principal, f.order.id));
      assert.equal(f.getResult()?.status,'ENTERED', 'Validation must not change the existing result');
    });
  }
  test(`${role}: target author can enter own result`, async () => {
    const f=fixture({role, own:true});
    const r=await f.service.enterLabResult(f.principal,f.order.id,validInput);
    assert.equal(f.mutations.length,1); assert.equal(f.mutations[0].op,'create');
    assert.equal(f.getResult()?.status,'ENTERED'); assert.equal(r.id,f.order.id);
  });
  test(`${role}: target author can validate own result`, async () => {
    const f=fixture({role, own:true,existing:true});
    const r=await f.service.validateLabResult(f.principal,f.order.id);
    assert.equal(f.mutations.length,1); assert.equal(f.mutations[0].op,'update');
    assert.equal(f.getResult()?.status,'VALIDATED'); assert.equal(r.id,f.order.id);
  });
}
test('external lab import path: unrelated professional cannot write target order', async () => {
  const f=fixture({role:'OTHER_PROVIDER',external:true});
  await rejectedBeforeMutation(f, ()=>f.service.enterLabResult(f.principal,f.order.id,validInput,f.source));
});
