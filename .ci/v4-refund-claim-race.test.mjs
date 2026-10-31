import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reserveCapturedRefund } from '../services/api/src/modules/billing/refund-reservation.ts';

const source = readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts', import.meta.url), 'utf8');
const refundStart = source.indexOf('  async refundPayment(');
const refundEnd = source.indexOf('  async professionalDashboard(', refundStart);
assert.ok(refundStart >= 0 && refundEnd > refundStart);
const body = text => text.slice(text.indexOf(') {') + 3, text.lastIndexOf('}')).replaceAll('(error as Error)', 'error');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const refundFn = new AsyncFunction('principal', 'paymentIntentId', 'input', 'ConflictException', 'BadRequestException', 'reserveCapturedRefund', body(source.slice(refundStart, refundEnd)));

class ConflictException extends Error { getStatus() { return 409; } }
class BadRequestException extends Error {}
const intent = { id: 'intent-1', invoiceId: 'invoice-1', providerId: 'provider-1', status: 'SUCCEEDED', gatewayIntentRef: 'mock-settled', amountMinor: 100, currency: 'USD' };
const principal = { accountId: 'synthetic-admin' };
const STALE_MS = 61_000;

function harness({ replies = [], provider = 'MOCK_PSP' } = {}) {
  const rows = new Map();
  const requests = [];
  let nextId = 1, serial = Promise.resolve();
  const tx = {
    $queryRaw: async () => [{ id: intent.id }],
    paymentIntent: { findUnique: async () => intent },
    paymentRefund: {
      findUnique: async ({ where }) => where.id ? rows.get(where.id) ?? null : [...rows.values()].find(r => r.idempotencyKey === where.idempotencyKey) ?? null,
      findUniqueOrThrow: async ({ where }) => rows.get(where.id) ?? (() => { throw Error('Missing refund'); })(),
      aggregate: async ({ where }) => ({
        _sum: { amountMinor: [...rows.values()].filter(r => r.paymentIntentId === where.paymentIntentId && where.status.in.includes(r.status)).reduce((sum, r) => sum + r.amountMinor, 0) },
      }),
      create: async ({ data }) => {
        if ([...rows.values()].some(r => r.idempotencyKey === data.idempotencyKey)) throw Error('Duplicate key');
        const row = { ...data, id: 'refund-' + nextId++, createdAt: new Date(), updatedAt: new Date() };
        rows.set(row.id, row);
        return row;
      },
      updateMany: async ({ where, data }) => {
        const row = rows.get(where.id);
        if (!row || row.status !== where.status ||
          (where.updatedAt && row.updatedAt.getTime() !== where.updatedAt.getTime())) return { count: 0 };
        Object.assign(row, data, { updatedAt: data.updatedAt || new Date() });
        return { count: 1 };
      },
    },
  };
  const service = {
    prisma: {
      paymentIntent: { findUnique: async () => intent },
      paymentRefund: {
        findUnique: tx.paymentRefund.findUnique,
        findUniqueOrThrow: tx.paymentRefund.findUniqueOrThrow,
        updateMany: tx.paymentRefund.updateMany,
      },
      $transaction: async fn => {
        const result = serial.then(() => fn(tx));
        serial = result.catch(() => undefined);
        return result;
      },
    },
    requireRefundAuthority: async () => {},
    idempotencyKey: key => key,
    audit: { write: async () => {} },
    payments: {
      name: () => provider,
      refund: async input => {
        requests.push({ ...input });
        const next = replies.length ? replies.shift() : { status: 'SUCCEEDED', reference: 'mock-refund' };
        if (next instanceof Error) throw next;
        return next;
      },
    },
    settleSuccessfulRefund: async id => {
      const row = rows.get(id);
      row.status = 'SUCCEEDED';
      row.updatedAt = new Date();
      return row;
    },
  };
  return {
    refund: input => refundFn.call(service, principal, intent.id, input, ConflictException, BadRequestException, reserveCapturedRefund),
    age: () => { for (const row of rows.values()) row.updatedAt = new Date(Date.now() - STALE_MS); },
    get gatewayCalls() { return requests.length; },
    get requests() { return requests; },
    get rows() { return [...rows.values()]; },
  };
}

test('same idempotency key reserves only once and sends one gateway request', async () => {
  const h = harness();
  const input = { idempotencyKey: 'same-key', amountMinor: 100, reason: 'test' };
  const two = await Promise.all([h.refund(input), h.refund(input)]);
  assert.equal(two[0].id, two[1].id);
  assert.equal(h.rows.length, 1);
  assert.equal(h.gatewayCalls, 1);
});

test('different refund keys cannot reserve more than the settled payment', async () => {
  const h = harness();
  const results = await Promise.allSettled([
    h.refund({ idempotencyKey: 'manual-key', amountMinor: 70 }),
    h.refund({ idempotencyKey: 'auto-compensation-key', amountMinor: 70 }),
  ]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(results.filter(r => r.status === 'rejected' && r.reason.getStatus?.() === 409).length, 1);
  assert.equal(h.rows.reduce((sum, r) => sum + r.amountMinor, 0), 70);
  assert.equal(h.gatewayCalls, 1);
});

test('a pending refund consumes refundable capacity before PSP settlement', async () => {
  const h = harness();
  const first = await h.refund({ idempotencyKey: 'one', amountMinor: 60 });
  assert.equal(first.status, 'SUCCEEDED');
  await assert.rejects(h.refund({ idempotencyKey: 'two', amountMinor: 41 }), e => e.getStatus?.() === 409);
  assert.equal(h.gatewayCalls, 1);
});

test('same key with a different amount is rejected', async () => {
  const h = harness();
  await h.refund({ idempotencyKey: 'same', amountMinor: 20 });
  await assert.rejects(h.refund({ idempotencyKey: 'same', amountMinor: 40 }), e => e.getStatus?.() === 409);
  assert.equal(h.gatewayCalls, 1);
});

test('ambiguous timeout retains PENDING and an aged same-key retry can settle once', async () => {
  const h = harness({ replies: [new Error('PSP transport timeout'), { status: 'SUCCEEDED', reference: 'saved-psp-ref' }] });
  const input = { idempotencyKey: 'timeout-once', amountMinor: 65, reason: 'original' };
  await assert.rejects(h.refund(input), /PSP transport timeout/);
  assert.equal(h.rows[0].status, 'PENDING');
  assert.equal((await h.refund(input)).status, 'PENDING', 'an immediate retry must not duplicate an in-flight PSP call');
  assert.equal(h.gatewayCalls, 1);
  h.age();
  assert.equal((await h.refund(input)).status, 'SUCCEEDED');
  assert.equal(h.rows.length, 1);
  assert.equal(h.gatewayCalls, 2);
  assert.equal(h.requests[1].idempotencyKey, 'timeout-once');
});

test('two concurrent aged retries claim one PSP replay', async () => {
  const h = harness({ replies: [new Error('lost reply'), { status: 'SUCCEEDED', reference: 'replayed' }] });
  const input = { idempotencyKey: 'stale-one', amountMinor: 80 };
  await assert.rejects(h.refund(input), /lost reply/);
  h.age();
  const two = await Promise.all([h.refund(input), h.refund(input)]);
  assert.equal(h.rows.length, 1);
  assert.equal(h.gatewayCalls, 2, 'exactly one retry wins the stale reservation');
  assert.equal(two.filter(row => row.id === h.rows[0].id).length, 2);
  assert.equal(h.rows[0].status, 'SUCCEEDED');
});

test('replay uses the persisted original reason, avoiding PSP idempotency conflict', async () => {
  const h = harness({ replies: [new Error('lost reply'), { status: 'SUCCEEDED', reference: 'replayed' }] });
  await assert.rejects(h.refund({ idempotencyKey: 'reason-key', amountMinor: 50, reason: 'original' }), /lost reply/);
  h.age();
  await h.refund({ idempotencyKey: 'reason-key', amountMinor: 50, reason: 'changed retry reason' });
  assert.equal(h.requests[1].reason, 'original');
  assert.equal(h.gatewayCalls, 2);
});

test('external PSP replay remains disabled without explicit UAT opt-in', async () => {
  const before = process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
  delete process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
  try {
    const h = harness({ provider: 'EXTERNAL_PSP', replies: [new Error('lost reply')] });
    const input = { idempotencyKey: 'external-default', amountMinor: 50 };
    await assert.rejects(h.refund(input), /lost reply/);
    h.age();
    assert.equal((await h.refund(input)).status, 'PENDING');
    assert.equal(h.gatewayCalls, 1);
  } finally {
    if (before === undefined) delete process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
    else process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED = before;
  }
});

test('failed PSP replay stays PENDING and renews the throttle', async () => {
  const h = harness({ replies: [new Error('first timeout'), new Error('retry timeout')] });
  const input = { idempotencyKey: 'double-timeout', amountMinor: 40 };
  await assert.rejects(h.refund(input), /first timeout/);
  h.age();
  await assert.rejects(h.refund(input), /retry timeout/);
  assert.equal(h.rows[0].status, 'PENDING');
  assert.equal((await h.refund(input)).status, 'PENDING');
  assert.equal(h.gatewayCalls, 2);
});

test('terminal SUCCEEDED and FAILED refunds are not replayed', async () => {
  const succeeded = harness();
  const input1 = { idempotencyKey: 'terminal-success', amountMinor: 30 };
  await succeeded.refund(input1);
  succeeded.age();
  await succeeded.refund(input1);
  assert.equal(succeeded.gatewayCalls, 1);
  const failed = harness({ replies: [{ status: 'FAILED', reference: 'failed-ref' }] });
  const input2 = { idempotencyKey: 'terminal-failure', amountMinor: 30 };
  assert.equal((await failed.refund(input2)).status, 'FAILED');
  failed.age();
  assert.equal((await failed.refund(input2)).status, 'FAILED');
  assert.equal(failed.gatewayCalls, 1);
});

test('non-production explicit opt-in replays a stale external PSP refund once', async () => {
  const beforeFlag = process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
  const beforeNode = process.env.NODE_ENV;
  process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED = 'true';
  process.env.NODE_ENV = 'test';
  try {
    const h = harness({ provider: 'EXTERNAL_PSP', replies: [new Error('network timeout'), { status: 'SUCCEEDED', reference: 'external-replayed' }] });
    const input = { idempotencyKey: 'external-opt-in', amountMinor: 30 };
    await assert.rejects(h.refund(input), /network timeout/);
    h.age();
    assert.equal((await h.refund(input)).status, 'SUCCEEDED');
    assert.equal(h.gatewayCalls, 2);
  } finally {
    if (beforeFlag === undefined) delete process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
    else process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED = beforeFlag;
    if (beforeNode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = beforeNode;
  }
});

test('production blocks external replay even if an opt-in flag is set', async () => {
  const beforeFlag = process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
  const beforeNode = process.env.NODE_ENV;
  process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED = 'true';
  process.env.NODE_ENV = 'production';
  try {
    const h = harness({ provider: 'EXTERNAL_PSP', replies: [new Error('network timeout')] });
    const input = { idempotencyKey: 'external-production', amountMinor: 30 };
    await assert.rejects(h.refund(input), /network timeout/);
    h.age();
    assert.equal((await h.refund(input)).status, 'PENDING');
    assert.equal(h.gatewayCalls, 1);
  } finally {
    if (beforeFlag === undefined) delete process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED;
    else process.env.PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED = beforeFlag;
    if (beforeNode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = beforeNode;
  }
});

test('late PENDING or FAILED PSP response cannot downgrade an already succeeded refund', async () => {
  for (const lateStatus of ['PENDING', 'FAILED']) {
    let releaseGateway;
    const response = new Promise(resolve => { releaseGateway = resolve; });
    const h = harness({ replies: [response] });
    const inFlight = h.refund({ idempotencyKey: 'late-' + lateStatus, amountMinor: 30 });
    for (let attempts = 0; attempts < 25 && h.gatewayCalls === 0; attempts += 1) await Promise.resolve();
    assert.equal(h.gatewayCalls, 1, 'PSP request must be in flight');
    assert.equal(h.rows.length, 1);
    h.rows[0].status = 'SUCCEEDED';
    releaseGateway({ status: lateStatus, reference: 'late-reference-' + lateStatus });
    const returned = await inFlight;
    assert.equal(returned.status, 'SUCCEEDED');
    assert.equal(h.rows[0].status, 'SUCCEEDED', lateStatus + ' must not overwrite terminal success');
  }
});

test('stale non-success PSP reply cannot overwrite a newer pending replay claim', async () => {
  let releaseOlderGateway;
  const oldResponse=new Promise(resolve => { releaseOlderGateway=resolve; });
  const h=harness({ replies: [oldResponse, { status:'PENDING', reference:'newer-replay-attempt' }] });
  const input={ idempotencyKey:'same-reservation', amountMinor:45, reason:'retry-safe' };
  const first=h.refund(input);
  for(let i=0;i<50&&h.gatewayCalls===0;i++) await Promise.resolve();
  assert.equal(h.gatewayCalls,1);
  h.age();
  // PostgreSQL's timestamp precision is milliseconds; ensure the simulated
  // replay claim uses a distinct clock tick from the original snapshot.
  await new Promise(resolve=>setTimeout(resolve,8));
  const later=await h.refund(input);
  assert.equal(later.status,'PENDING');
  assert.equal(h.gatewayCalls,2);
  assert.equal(h.rows[0].gatewayRefundRef,'newer-replay-attempt');
  releaseOlderGateway({ status:'FAILED', reference:'stale-old-worker' });
  const oldFinal=await first;
  assert.equal(oldFinal.status,'PENDING');
  assert.equal(h.rows[0].gatewayRefundRef,'newer-replay-attempt');
});
