import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Run the real refund and action handlers. Replace only browser prompts and
// the network boundary: no financial request is ever sent by this suite.
const source = readFileSync(new URL('../components/FinanceOperations.tsx', import.meta.url), 'utf8');
const start = source.indexOf('  async function action(');
const end = source.indexOf('\n  async function rework(', start);
assert.ok(start >= 0 && end > start, 'finance handlers must be present');
const handlers = source.slice(start, end)
  .replace('body: Record<string, unknown>', 'body')
  .replace('item: PaymentItem', 'item');

async function run(prompts) {
  const requests = [], errors = [];
  const refund = new Function('window', 'c', 'setError', 'setMutating', 'setMessage', 'fetch', 'load', 'crypto', handlers + '; return refund;')(
    { prompt: () => { assert.ok(prompts.length); return prompts.shift(); } },
    { refundAmountPrompt: 'amount', refundReasonPrompt: 'reason', invalidAmount: 'invalid', failed: 'failed', success: 'success' },
    (e) => errors.push(e), () => {}, () => {},
    async (url, options) => { requests.push({ url, method: options.method, body: JSON.parse(options.body) }); return { ok: true, json: async () => ({}) }; },
    async () => {}, { randomUUID: () => 'test-id' });
  await refund({ refundableMinor: 100, paymentIntentId: 'test-payment' });
  return { requests, errors };
}

test('cancelling the reason sends no refund request', async () => {
  assert.deepEqual((await run(['100', null])).requests, []);
});
test('cancelling the amount sends no refund request', async () => {
  assert.deepEqual((await run([null])).requests, []);
});
for (const amount of ['0', '101', '1.5', 'invalid']) {
  test(`invalid amount ${amount} sends no refund request`, async () => {
    const result = await run([amount]);
    assert.deepEqual(result.requests, []);
    assert.deepEqual(result.errors, ['invalid']);
  });
}
test('confirmed refund preserves the amount, reason and idempotency key', async () => {
  assert.deepEqual((await run(['100', 'ADMIN_FINANCE'])).requests, [{
    url: '/api/admin/finance/actions', method: 'POST', body: {
      action: 'REFUND_PAYMENT', resourceId: 'test-payment', amountMinor: 100,
      reason: 'ADMIN_FINANCE', idempotencyKey: 'admin-refund-test-id'
    }
  }]);
});
test('confirming an empty optional reason preserves existing behavior', async () => {
  const { requests } = await run(['25', '']);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.amountMinor, 25);
  assert.equal(requests[0].body.reason, '');
});
