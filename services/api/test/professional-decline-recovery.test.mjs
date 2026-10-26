import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const ts = require('typescript');
const workerPath = fileURLToPath(new URL('../src/modules/billing/professional-decline-compensation-worker.service.ts', import.meta.url));
const oldLoad = Module._load, oldTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, file) => module._compile(ts.transpileModule(readFileSync(file, 'utf8'), {
  fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    experimentalDecorators: true, emitDecoratorMetadata: true },
}).outputText, file);
Module._load = function(request, parent, isMain) {
  if (parent?.filename === workerPath && request.includes('infrastructure/prisma')) return { PrismaService: class {} };
  if (parent?.filename === workerPath && request.includes('infrastructure/audit')) return { DatabaseAuditService: class {} };
  if (parent?.filename === workerPath && request === './professional-decline-compensation.service') return { ProfessionalDeclineCompensationService: class {} };
  return oldLoad.apply(this, arguments);
};
test.after(() => { Module._load = oldLoad; require.extensions['.ts'] = oldTs; });

const now = new Date('2026-10-24T10:00:00.000Z');
const config = { enabled: true, pollMs: 1000, batchSize: 10, maxAttempts: 3,
  leaseSeconds: 60, retryBaseSeconds: 10 };

function fixture(rows, outcomes = {}) {
  const state = { jobs: rows.map(row => ({ attemptCount: 0, nextAttemptAt: now, leaseUntil: null, ...row })),
    calls: [], audits: [] };
  const matches = (job, where) => {
    if (typeof where.status === 'string' && job.status !== where.status) return false;
    if (where.status?.in && !where.status.in.includes(job.status)) return false;
    if (where.leaseUntil?.lte && !(job.leaseUntil && job.leaseUntil <= where.leaseUntil.lte)) return false;
    if (where.nextAttemptAt?.lte && job.nextAttemptAt > where.nextAttemptAt.lte) return false;
    if (where.attemptCount?.lt !== undefined && job.attemptCount >= where.attemptCount.lt) return false;
    if (where.id && job.id !== where.id) return false;
    return true;
  };
  const prisma = { professionalDeclineCompensationJob: {
    findMany: async ({ where, take }) => state.jobs.filter(job => matches(job, where)).slice(0, take),
    updateMany: async ({ where, data }) => {
      const matchesRows = state.jobs.filter(job => matches(job, where));
      for (const job of matchesRows) Object.assign(job, data);
      return { count: matchesRows.length };
    },
    findUnique: async ({ where }) => state.jobs.find(x => x.id === where.id) ?? null,
  } };
  const compensate = { compensateDecline: async id => {
    state.calls.push(id);
    const job = state.jobs.find(x => x.id === id);
    job.attemptCount += 1;
    const status = outcomes[id] ?? 'SUCCEEDED';
    job.status = status;
    return { jobId: id, status, sourceKind: job.sourceKind, amountMinor: job.amountMinor, currency: 'SAR' };
  } };
  const audit = { write: async entry => { state.audits.push(entry); } };
  const { ProfessionalDeclineCompensationWorkerService } = require(workerPath);
  return { state, prisma, worker: new ProfessionalDeclineCompensationWorkerService(prisma, compensate, audit) };
}

test('billing module registers V4-only compensation worker', () => {
  const source = readFileSync(new URL('../src/modules/billing/billing.module.ts', import.meta.url), 'utf8');
  assert.match(source, /import \{ ProfessionalDeclineCompensationWorkerService \} from/);
  assert.match(source, /providers: \[[^\]]*ProfessionalDeclineCompensationWorkerService/);
});

test('V4 worker drains committed compensation when new professional decisions are disabled', () => {
  const { professionalCompensationWorkerConfiguration } = require(workerPath);
  assert.equal(professionalCompensationWorkerConfiguration({
    CAREPOINT_DEPLOYMENT_TARGET: 'v3', CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED: 'true',
    CAREPOINT_V4_COMPENSATION_WORKER_ENABLED: 'true',
  }).enabled, false);
  assert.equal(professionalCompensationWorkerConfiguration({
    CAREPOINT_DEPLOYMENT_TARGET: 'v4', CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED: 'false',
    CAREPOINT_V4_COMPENSATION_WORKER_ENABLED: 'true',
  }).enabled, true, 'rollback disables new decisions but may not strand existing financial obligations');
  assert.equal(professionalCompensationWorkerConfiguration({
    CAREPOINT_DEPLOYMENT_TARGET: 'v4', CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED: 'true',
    CAREPOINT_V4_COMPENSATION_WORKER_ENABLED: 'false',
  }).enabled, false, 'worker activation still requires its own explicit flag');
  assert.equal(professionalCompensationWorkerConfiguration({
    CAREPOINT_DEPLOYMENT_TARGET: 'v4', CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED: 'true',
    CAREPOINT_V4_COMPENSATION_WORKER_ENABLED: 'true',
  }).enabled, true);
});

test('due jobs are processed once and completed jobs never replay on the next poll', async () => {
  const f = fixture([
    { id: 'card', status: 'PENDING', sourceKind: 'CARD_PAYMENT', amountMinor: 5100 },
    { id: 'insurer', status: 'PENDING', sourceKind: 'INSURANCE_AUTHORIZATION', amountMinor: 11900 },
  ]);
  const first = await f.worker.runOnce(now, config);
  assert.deepEqual(f.state.calls.sort(), ['card', 'insurer']);
  assert.equal(first.succeeded, 2);
  await f.worker.runOnce(now, config);
  assert.equal(f.state.calls.length, 2);
});

test('expired PROCESSING lease is recovered and retried with the original outbox ID', async () => {
  const f = fixture([{ id: 'crashed', status: 'PROCESSING', sourceKind: 'CARD_PAYMENT', amountMinor: 15500,
    attemptCount: 1, leaseUntil: new Date(now.getTime() - 1000) }]);
  const result = await f.worker.runOnce(now, config);
  assert.equal(result.recovered, 1);
  assert.deepEqual(f.state.calls, ['crashed']);
  assert.equal(f.state.jobs[0].status, 'SUCCEEDED');
});

test('timeout failure is scheduled for delayed retry, not hot-looped', async () => {
  const f = fixture([{ id: 'timeout', status: 'PENDING', sourceKind: 'CARD_PAYMENT', amountMinor: 15500 }], { timeout: 'FAILED' });
  const first = await f.worker.runOnce(now, config);
  assert.equal(first.failed, 1);
  assert.ok(f.state.jobs[0].nextAttemptAt > now);
  await f.worker.runOnce(new Date(now.getTime() + 1000), config);
  assert.deepEqual(f.state.calls, ['timeout']);
  await f.worker.runOnce(new Date(now.getTime() + 20_000), config);
  assert.deepEqual(f.state.calls, ['timeout', 'timeout']);
});

test('permanent unreconciled exposure stays FAILED and remains visible for manual operations', async () => {
  const f = fixture([{ id: 'unmatched', status: 'FAILED', sourceKind: 'UNMATCHED_FINANCIAL_EXPOSURE',
    amountMinor: 15500, attemptCount: 1, lastErrorCode: 'UNMATCHED_CAPTURED_FUNDS' }]);
  const result = await f.worker.runOnce(now, config);
  assert.equal(result.succeeded, 0);
  assert.deepEqual(f.state.calls, []);
  assert.equal(f.state.jobs[0].status, 'FAILED');
});

test('insurer success and failed copay stay separate; only unresolved copay is retried', async () => {
  const f = fixture([
    { id: 'auth', status: 'SUCCEEDED', sourceKind: 'INSURANCE_AUTHORIZATION', amountMinor: 11900 },
    { id: 'copay', status: 'FAILED', sourceKind: 'CARD_PAYMENT', amountMinor: 5100,
      attemptCount: 1, lastErrorCode: 'COMPENSATION_PROVIDER_OR_RECONCILIATION_FAILED' },
  ], { copay: 'SUCCEEDED' });
  await f.worker.runOnce(now, config);
  assert.deepEqual(f.state.calls, ['copay']);
  assert.equal(f.state.jobs[0].status, 'SUCCEEDED');
  assert.equal(f.state.jobs[1].status, 'SUCCEEDED');
});

test('temporary DB polling failure does not reject and kill the interval worker', async () => {
  const f = fixture([]);
  f.prisma.professionalDeclineCompensationJob.findMany = async () => { throw new Error('database restarting'); };
  const result = await f.worker.runOnce(now, config);
  assert.equal(result.errors, 1);
  assert.equal(result.processed, 0);
});
