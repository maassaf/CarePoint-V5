import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts', import.meta.url), 'utf8');
const refundStart = source.indexOf('  async refundPayment(');
const reservationStart = source.indexOf('  private async reserveRefund(', refundStart);
const nextStart = source.indexOf('  async professionalDashboard(', reservationStart);
assert.ok(refundStart >= 0 && reservationStart > refundStart && nextStart > reservationStart);
const body = text => text.slice(text.indexOf(') {') + 3, text.lastIndexOf('}'));
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
const refundFn = new AsyncFunction('principal', 'paymentIntentId', 'input', 'ConflictException', 'BadRequestException', body(source.slice(refundStart, reservationStart)));
const reserveFn = new AsyncFunction('intent', 'amountMinor', 'idempotencyKey', 'reason', 'ConflictException', 'Prisma', 'FINANCIAL_RETRIES', body(source.slice(reservationStart, nextStart)));

class ConflictException extends Error { getStatus() { return 409; } }
class BadRequestException extends Error {}
const Prisma = { TransactionIsolationLevel: { Serializable: 'Serializable' } };
const intent = { id: 'intent-1', invoiceId: 'invoice-1', providerId: 'provider-1', status: 'SUCCEEDED', gatewayIntentRef: 'mock-settled', amountMinor: 100, currency: 'USD' };
const principal = { accountId: 'synthetic-admin' };

function harness() {
  const rows = new Map();
  let gatewayCalls = 0, nextId = 1, serial = Promise.resolve();
  const tx = {
    paymentRefund: {
      findUnique: async ({ where }) => [...rows.values()].find(r => r.idempotencyKey === where.idempotencyKey) ?? null,
      findMany: async ({ where }) => [...rows.values()].filter(r => r.paymentIntentId === where.paymentIntentId && r.status !== 'FAILED').map(r => ({ amountMinor: r.amountMinor })),
      create: async ({ data }) => { const row = { ...data, id: `refund-${nextId++}` }; rows.set(row.id, row); return row; },
    },
  };
  const service = {
    prisma: {
      paymentIntent: { findUnique: async () => intent },
      paymentRefund: {
        findUnique: tx.paymentRefund.findUnique,
        update: async ({ where, data }) => { const r = rows.get(where.id); Object.assign(r, data); return r; },
      },
      $transaction: async fn => {
        const result = serial.then(() => fn(tx));
        serial = result.catch(() => undefined);
        return result;
      },
    },
    requireRefundAuthority: async () => {},
    idempotencyKey: key => key,
    isPrismaError: () => false,
    audit: { write: async () => {} },
    payments: { refund: async () => { gatewayCalls++; return { status: 'SUCCEEDED', reference: 'mock-refund' }; } },
    settleSuccessfulRefund: async id => { const r = rows.get(id); r.status = 'SUCCEEDED'; return r; },
  };
  service.reserveRefund = (...args) => reserveFn.call(service, ...args, ConflictException, Prisma, 3);
  return {
    refund: input => refundFn.call(service, principal, intent.id, input, ConflictException, BadRequestException),
    get gatewayCalls() { return gatewayCalls; },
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
