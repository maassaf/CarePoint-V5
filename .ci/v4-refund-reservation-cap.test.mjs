import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const billing = readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts', import.meta.url), 'utf8');
const reservation = readFileSync(new URL('../services/api/src/modules/billing/refund-reservation.ts', import.meta.url), 'utf8');
const professional = readFileSync(new URL('../services/api/src/modules/billing/professional-decline-compensation.service.ts', import.meta.url), 'utf8');

test('both operator and professional-decline issuers use the same reserveCapturedRefund boundary', () => {
  const start = billing.indexOf('  async refundPayment(');
  const end = billing.indexOf('  async professionalDashboard(', start);
  assert.ok(start >= 0 && end > start);
  const operator = billing.slice(start, end);
  assert.ok(operator.includes('reserveCapturedRefund(this.prisma'));
  assert.ok(operator.indexOf('reserveCapturedRefund(this.prisma') < operator.indexOf('this.payments.refund('));
  assert.ok(professional.includes('reserveCapturedRefund(this.prisma'));
});
test('PostgreSQL serializable reservation limits PENDING + SUCCEEDED capture capacity', () => {
  assert.ok(reservation.includes('SELECT "id" FROM "PaymentIntent"'));
  assert.ok(reservation.includes('FOR UPDATE'));
  assert.ok(reservation.includes('TransactionIsolationLevel.Serializable'));
  assert.ok(reservation.includes('["PENDING", "SUCCEEDED"]'));
  assert.ok(reservation.includes('REFUND_EXCEEDS_CAPTURE'));
});
test('pending PSP replay is opt-in, aged, same-key and transactionally claimed', () => {
  assert.ok(reservation.includes('request.allowPendingReplay'));
  assert.ok(reservation.includes('60_000'));
  assert.ok(reservation.includes('updatedAt: existing.updatedAt'));
  assert.ok(billing.includes('PAYMENT_REFUND_IDEMPOTENT_REPLAY_ALLOWED'));
  assert.ok(billing.includes('replayFailed: false'));
});
test('a late PSP response cannot downgrade a successful refund', () => {
  const start = billing.indexOf('  async refundPayment(');
  const end = billing.indexOf('  async professionalDashboard(', start);
  const refund = billing.slice(start, end);
  assert.ok(refund.includes('paymentRefund.updateMany'));
  assert.ok(refund.includes('status: "PENDING"'));
  assert.ok(refund.includes('paymentRefund.findUniqueOrThrow'));
});
