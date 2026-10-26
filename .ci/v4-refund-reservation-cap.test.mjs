import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts', import.meta.url), 'utf8');
const start = source.indexOf('  async refundPayment(');
const end = source.indexOf('  async professionalDashboard(', start);
const method = source.slice(start, end);

test('refund reservation is committed before calling the gateway', () => {
  assert.ok(method.includes('this.reserveRefund('));
  assert.ok(method.indexOf('this.reserveRefund(') < method.indexOf('this.payments.refund('));
});

test('shared reservation includes pending refunds and uses serializable isolation', () => {
  const start = source.indexOf('  private async reserveRefund(');
  const end = source.indexOf('  async professionalDashboard(', start);
  assert.ok(start >= 0 && end > start, 'missing common reservation method');
  const reserve = source.slice(start, end);
  assert.ok(reserve.includes('paymentRefund.findMany'));
  assert.ok(reserve.includes('status: { not: "FAILED" }'));
  assert.ok(reserve.includes('TransactionIsolationLevel.Serializable'));
  assert.ok(reserve.includes('paymentRefund.create'));
  assert.ok(reserve.includes('P2034'));
});
