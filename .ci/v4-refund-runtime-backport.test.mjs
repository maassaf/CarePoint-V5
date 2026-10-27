import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Run the production methods, substituting only the database and PSP boundaries.
// The fixture supports both the original runtime (RED) and the backport (GREEN).
const source = readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts', import.meta.url), 'utf8');
const refundStart = source.indexOf('  async refundPayment(');
const reservationStart = source.indexOf('  private async reserveRefund(', refundStart);
const dashboardStart = source.indexOf('  async professionalDashboard(', refundStart);
assert.ok(refundStart >= 0 && dashboardStart > refundStart, 'refund method must exist');
const methodBody = text => text.slice(text.indexOf(') {') + 3, text.lastIndexOf('}'));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const refundFn = new AsyncFunction('principal', 'paymentIntentId', 'input', 'ConflictException', 'BadRequestException', methodBody(source.slice(refundStart, reservationStart >= 0 ? reservationStart : dashboardStart)));
const reserveFn = reservationStart >= 0
  ? new AsyncFunction('intent', 'amountMinor', 'idempotencyKey', 'reason', 'ConflictException', 'Prisma', 'FINANCIAL_RETRIES', methodBody(source.slice(reservationStart, dashboardStart)))
  : null;

class ConflictException extends Error { getStatus() { return 409; } }
class BadRequestException extends Error { getStatus() { return 400; } }
class KnownPrismaError extends Error { constructor(code) { super(code); this.code = code; } }
const Prisma = { TransactionIsolationLevel: { Serializable: 'Serializable' } };
const intent = { id: 'i1', invoiceId: 'inv1', providerId: 'p1', status: 'SUCCEEDED', gatewayIntentRef: 'original-capture', amountMinor: 100, currency: 'USD' };

function harness({ replies = [], provider = 'MOCK_PSP', prismaFailures = [] } = {}) {
  const rows = new Map();
  const requests = [];
  let nextId = 1;
  let txQueue = Promise.resolve();
  const paymentRefund = {
    findUnique: async ({ where }) => where.id ? rows.get(where.id) ?? null : [...rows.values()].find(row => row.idempotencyKey === where.idempotencyKey) ?? null,
    findUniqueOrThrow: async ({ where }) => rows.get(where.id) ?? (() => { throw new Error('refund missing'); })(),
    findMany: async ({ where }) => [...rows.values()].filter(row => row.paymentIntentId === where.paymentIntentId &&
      (where.status === 'SUCCEEDED' ? row.status === 'SUCCEEDED' : where.status?.not ? row.status !== where.status.not : true)).map(row => ({ amountMinor: row.amountMinor })),
    create: async ({ data }) => {
      if ([...rows.values()].some(row => row.idempotencyKey === data.idempotencyKey)) throw new KnownPrismaError('P2002');
      const row = { id: `r${nextId++}`, ...data, createdAt: new Date(), updatedAt: new Date() };
      rows.set(row.id, row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = rows.get(where.id);
      Object.assign(row, data, { updatedAt: new Date() });
      return row;
    },
    updateMany: async ({ where, data }) => {
      const row = rows.get(where.id);
      if (!row || row.status !== where.status || (where.updatedAt && row.updatedAt.getTime() !== where.updatedAt.getTime())) return { count: 0 };
      Object.assign(row, data, { updatedAt: new Date() });
      return { count: 1 };
    },
  };
  const service = {
    prisma: {
      paymentIntent: { findUnique: async () => intent },
      paymentRefund,
      $transaction: async (fn, options) => {
        assert.equal(options.isolationLevel, 'Serializable');
        const result = txQueue.then(() => {
          if (prismaFailures.length) throw new KnownPrismaError(prismaFailures.shift());
          return fn({ paymentRefund });
        });
        txQueue = result.catch(() => undefined);
        return result;
      },
    },
    requireRefundAuthority: async () => undefined,
    idempotencyKey: key => key,
    isPrismaError: (error, code) => error instanceof KnownPrismaError && error.code === code,
    audit: { write: async () => undefined },
    payments: {
      name: () => provider,
      refund: async data => {
        requests.push({ ...data });
        const reply = replies.length ? replies.shift() : { status: 'SUCCEEDED', reference: 'psp-success' };
        if (reply instanceof Error) throw reply;
        return reply;
      },
    },
    settleSuccessfulRefund: async id => {
      const row = rows.get(id);
      row.status = 'SUCCEEDED';
      row.updatedAt = new Date();
      return row;
    },
  };
  if (reserveFn) service.reserveRefund = (...args) => reserveFn.call(service, ...args, ConflictException, Prisma, 3);
  return {
    refund: (key, amountMinor, reason = 'original') => refundFn.call(service, { accountId: 'synthetic-admin' }, intent.id, { idempotencyKey: key, amountMinor, reason }, ConflictException, BadRequestException),
    age: () => { for (const row of rows.values()) row.updatedAt = new Date(Date.now() - 61_000); },
    get rows() { return [...rows.values()]; },
    get requests() { return requests; },
  };
}

test('PENDING refund reserves capacity before a second PSP request', async () => {
  const h = harness({ replies: [{ status: 'PENDING', reference: 'pending-one' }] });
  assert.equal((await h.refund('first', 70)).status, 'PENDING');
  await assert.rejects(h.refund('second', 70), error => error.getStatus?.() === 409);
  assert.equal(h.requests.length, 1);
  assert.deepEqual(h.rows.map(row => row.amountMinor), [70]);
});

test('concurrent distinct keys cannot overbook one settled capture', async () => {
  const h = harness({ replies: [{ status: 'PENDING', reference: 'pending' }, { status: 'PENDING', reference: 'pending-two' }] });
  const results = await Promise.allSettled([h.refund('manual', 70), h.refund('automatic', 70)]);
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(results.filter(row => row.status === 'rejected' && row.reason.getStatus?.() === 409).length, 1);
  assert.equal(h.requests.length, 1);
});

test('same key reused for a different amount is rejected', async () => {
  const h = harness();
  await h.refund('immutable', 20);
  await assert.rejects(h.refund('immutable', 40), error => error.getStatus?.() === 409);
  assert.equal(h.requests.length, 1);
});

test('mock PSP transport timeout supports exactly one aged replay with the original reason', async () => {
  const h = harness({ replies: [new Error('transport lost'), { status: 'SUCCEEDED', reference: 'settled-on-retry' }] });
  await assert.rejects(h.refund('retry', 65, 'original'), /transport lost/);
  assert.equal(h.rows[0].status, 'PENDING');
  assert.equal((await h.refund('retry', 65, 'changed')).status, 'PENDING');
  h.age();
  assert.equal((await h.refund('retry', 65, 'changed')).status, 'SUCCEEDED');
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[1].reason, 'original');
});

test('late FAILED PSP reply cannot downgrade a concurrent SUCCEEDED result', async () => {
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  const h = harness({ replies: [delayed] });
  const running = h.refund('late', 30);
  for (let n = 0; n < 100 && h.requests.length === 0; n++) await Promise.resolve();
  assert.equal(h.requests.length, 1);
  h.rows[0].status = 'SUCCEEDED';
  release({ status: 'FAILED', reference: 'late-failure' });
  assert.equal((await running).status, 'SUCCEEDED');
  assert.equal(h.rows[0].status, 'SUCCEEDED');
});

test('external PSP stale claims never replay without explicit opt-in', async () => {
  const h = harness({ provider: 'EXTERNAL_PSP', replies: [new Error('unknown outcome')] });
  await assert.rejects(h.refund('external', 40), /unknown outcome/);
  h.age();
  assert.equal((await h.refund('external', 40)).status, 'PENDING');
  assert.equal(h.requests.length, 1);
});

test('serialization conflict retries before contacting PSP', async () => {
  const h = harness({ prismaFailures: ['P2034'] });
  assert.equal((await h.refund('retry-serializable', 40)).status, 'SUCCEEDED');
  assert.equal(h.requests.length, 1);
  assert.equal(h.rows.length, 1);
});
