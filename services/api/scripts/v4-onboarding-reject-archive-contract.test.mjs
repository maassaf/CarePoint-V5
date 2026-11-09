import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const source = readFileSync(new URL('../src/modules/onboarding/persistent-onboarding.service.ts', import.meta.url), 'utf8');
const start = '  async reject(principal: AuthPrincipal, onboardingId: string, note?: string) {';
const end = '\n  async approve(';
assert.equal(source.split(start).length, 2);
assert.equal(source.split(end).length, 2);
let method = source.slice(source.indexOf(start), source.indexOf(end));
assert.ok(method.endsWith('  }\n'));
if (process.env.R29_MUTATE === '1') {
  const guard = '      if (!provider || provider.class !== record.kind) throw new ConflictException("Provider domain does not match onboarding.");\n';
  assert.equal(method.split(guard).length, 2);
  const original = method;
  method = method.replace(guard, '');
  assert.notEqual(method, original);
  console.log('mutation method sha256', createHash('sha256').update(method).digest('hex'));
}
class BadRequestException extends Error {}
class NotFoundException extends Error {}
class ConflictException extends Error {}
const body = method.slice(start.length, -4);
const reject = new Function('BadRequestException', 'NotFoundException', 'ConflictException', `return async function(principal,onboardingId,note) {${body}\n}`)(BadRequestException, NotFoundException, ConflictException);
const principal = { accountId: 'reviewer' };
function setup({ kind = 'DOCTOR', state = 'PENDING_REVIEW', provider = { id: 'p', class: kind, status: 'ACTIVE' }, archiveError, missing = false, denied = false } = {}) {
  const calls = [];
  const credentials = [{ id: 'credential', documents: [{ id: 'doc' }] }];
  const record = { userId: 'applicant', kind, state, credentials, providerCategory: { family: 'transport' } };
  const result = { id: 'onboarding-result' };
  let resolved = false;
  const tx = {
    provider: {
      findUnique: async (args) => { calls.push('lookup'); assert.deepEqual(args, { where: { userId: 'applicant' } }); return provider; },
      update: async (args) => { calls.push('provider'); assert.deepEqual(args, { where: { id: 'p' }, data: { status: 'REJECTED' } }); },
    },
    providerGovernanceHistory: { create: async (args) => { calls.push('history'); assert.deepEqual(args.data, { providerId: 'p', domain: 'PROVIDER', targetId: 'p', fromStatus: provider.status, toStatus: 'REJECTED', reason: 'reason', actorId: 'reviewer' }); } },
    providerOnboarding: { update: async (args) => { calls.push('onboarding'); assert.equal(args.where.id, 'id'); assert.equal(args.data.state, 'REJECTED'); assert.equal(args.data.reviewNote, 'reason'); assert.equal(args.data.reviewerActorId, 'reviewer'); assert.ok(args.data.reviewedAt instanceof Date); assert.deepEqual(args.include, { credentials: true, specialty: true, providerCategory: true }); return result; } },
  };
  const receiver = {
    requireReviewPermission: () => { if (denied) throw new Error('denied'); },
    prisma: { providerOnboarding: { findUnique: async (args) => { assert.deepEqual(args, { where: { id: 'id' }, include: { credentials: { include: { documents: true } } } }); return missing ? null : record; } }, provider: new Proxy({}, { get() { throw new Error('root provider access'); } }), $transaction: async (fn) => { const value = await fn(tx); resolved = true; return value; } },
    archiveOnboardingCredentials: async (...args) => { calls.push('archive'); assert.deepEqual(args, [tx, 'p', credentials, 'reviewer', 'Application rejected during onboarding review.']); if (archiveError) throw archiveError; },
    auth: { revokeAll: async (...args) => { assert.ok(resolved); calls.push('revoke'); assert.deepEqual(args, [principal, 'applicant']); } },
    audit: { write: async (args) => { assert.ok(resolved); calls.push('audit'); assert.deepEqual(args, { actorId: 'reviewer', action: 'ONBOARDING_REJECTED', objectType: 'PROVIDER_ONBOARDING', objectId: 'id', result: 'SUCCESS', metadata: { kind, accountId: 'applicant', note: 'reason' } }); } },
  };
  return { calls, result, run: (note = ' reason ') => reject.call(receiver, principal, 'id', note) };
}
for (const kind of ['DOCTOR', 'OTHER_PROVIDER']) for (const state of ['PENDING_REVIEW', 'REQUEST_CHANGES']) {
  for (const mode of ['missing', 'wrong']) test(`${kind} ${state} ${mode} rejects without writes`, async () => {
    const f = setup({ kind, state, provider: mode === 'missing' ? null : { id: 'p', class: kind === 'DOCTOR' ? 'OTHER_PROVIDER' : 'DOCTOR', status: 'ACTIVE' } });
    await assert.rejects(f.run(), { name: 'Error', message: 'Provider domain does not match onboarding.', constructor: ConflictException });
    assert.deepEqual(f.calls, ['lookup']);
  });
  test(`${kind} ${state} matching provider preserves orchestration`, async () => {
    const f = setup({ kind, state }); assert.equal(await f.run(), f.result);
    assert.deepEqual(f.calls, ['lookup', 'archive', 'provider', 'history', 'onboarding', 'revoke', 'audit']);
  });
  test(`${kind} ${state} archive failure stops subsequent effects`, async () => {
    const error = new Error('archive failed'); const f = setup({ kind, state, archiveError: error });
    await assert.rejects(f.run(), e => e === error); assert.deepEqual(f.calls, ['lookup', 'archive']);
  });
}
test('already rejected provider does not create history', async () => { const f = setup({ provider: { id: 'p', class: 'DOCTOR', status: 'REJECTED' } }); await f.run(); assert.deepEqual(f.calls, ['lookup', 'archive', 'provider', 'onboarding', 'revoke', 'audit']); });
test('blank note rejected', async () => { const f = setup(); await assert.rejects(f.run('  '), BadRequestException); assert.deepEqual(f.calls, []); });
test('missing onboarding rejected', async () => { const f = setup({ missing: true }); await assert.rejects(f.run(), NotFoundException); assert.deepEqual(f.calls, []); });
test('invalid state rejected', async () => { const f = setup({ state: 'DRAFT' }); await assert.rejects(f.run(), ConflictException); assert.deepEqual(f.calls, []); });
test('permission failure stops work', async () => { const f = setup({ denied: true }); await assert.rejects(f.run(), /denied/); assert.deepEqual(f.calls, []); });
