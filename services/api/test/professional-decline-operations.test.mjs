import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarizeDeclineCompensationJobs } from '../src/modules/admin-finance/professional-decline-operations.engine.ts';

const now = new Date('2026-10-24T12:00:00Z');
const event = { id: 'decision-1', appointmentId: 'visit-1', providerId: 'provider-1' };
const job = (id, sourceKind, status, amountMinor, more = {}) => ({
  id, decisionEventId: event.id, decisionEvent: event, sourceKind, sourceRef: id,
  status, amountMinor, currency: 'SAR', externalRef: status === 'SUCCEEDED' ? `gateway-${id}` : null,
  attemptCount: 1, lastErrorCode: null, leaseUntil: null,
  createdAt: new Date('2026-10-24T11:00:00Z'), updatedAt: new Date('2026-10-24T11:00:00Z'),
  nextAttemptAt: now, ...more,
});

test('mixed 70/30 pending copay remains PARTIAL and visible for finance review', () => {
  const insurer = job('insurer', 'INSURANCE_AUTHORIZATION', 'SUCCEEDED', 11900);
  const copay = job('card', 'CARD_PAYMENT', 'FAILED', 5100,
    { lastErrorCode: 'COMPENSATION_PROVIDER_OR_RECONCILIATION_FAILED' });
  const result = summarizeDeclineCompensationJobs([insurer, copay], now);
  assert.equal(result.decisions[0].status, 'PARTIAL');
  assert.equal(result.decisions[0].totalAmountMinor, 17000);
  assert.equal(result.decisions[0].settledAmountMinor, 11900);
  assert.equal(result.openLegs.length, 1);
  assert.equal(result.openLegs[0].nextAction, 'RECONCILE_AND_RETRY');
  assert.equal(result.openLegs[0].gatewayReferenceRecorded, false);
});

test('processing lease overdue becomes an alert but no success or manual refund button', () => {
  const result = summarizeDeclineCompensationJobs([
    job('late', 'CARD_PAYMENT', 'PROCESSING', 15500,
      { leaseUntil: new Date('2026-10-24T11:59:00Z') }),
  ], now);
  assert.equal(result.decisions[0].status, 'PENDING');
  assert.equal(result.openLegs[0].nextAction, 'INVESTIGATE_EXPIRED_LEASE');
  assert.equal(result.openLegs[0].requiresReview, true);
  assert.equal('refundAction' in result.openLegs[0], false);
});

test('overdue pending compensation is visible as a finance alert when the worker is stalled', () => {
  const overdue = job('stalled', 'CARD_PAYMENT', 'PENDING', 15500,
    { nextAttemptAt: new Date('2026-10-24T11:40:00Z') });
  const result = summarizeDeclineCompensationJobs([overdue], now);
  assert.equal(result.openLegs[0].nextAction, 'INVESTIGATE_STALLED_PENDING');
  assert.equal(result.openLegs[0].requiresReview, true);
  const recent = job('recent', 'CARD_PAYMENT', 'PENDING', 15500,
    { nextAttemptAt: new Date('2026-10-24T11:50:00Z') });
  assert.equal(summarizeDeclineCompensationJobs([recent], now).openLegs[0].nextAction, 'WAIT_FOR_WORKER');
});

test('fully compensated decisions have no open legs and exact monetary totals', () => {
  const result = summarizeDeclineCompensationJobs([
    job('insurer', 'INSURANCE_AUTHORIZATION', 'SUCCEEDED', 11900),
    job('card', 'CARD_PAYMENT', 'SUCCEEDED', 5100),
  ], now);
  assert.equal(result.decisions[0].status, 'SUCCEEDED');
  assert.equal(result.decisions[0].settledAmountMinor, 17000);
  assert.equal(result.openLegs.length, 0);
});

test('missing gateway reference despite SUCCEEDED status is an inconsistency, not concealed', () => {
  const result = summarizeDeclineCompensationJobs([
    job('insurer', 'INSURANCE_AUTHORIZATION', 'SUCCEEDED', 15500, { externalRef: null }),
  ], now);
  assert.equal(result.decisions[0].status, 'FAILED');
  assert.equal(result.openLegs[0].nextAction, 'VERIFY_SETTLEMENT_REFERENCE');
  assert.equal(result.openLegs[0].requiresReview, true);
});

test('admin-only read endpoint uses the existing finance guard and never adds refund mutations', () => {
  const source = readFileSync(new URL('../src/modules/admin-finance/admin-finance.module.ts', import.meta.url), 'utf8');
  assert.match(source, /async declineCompensations\(principal: AuthPrincipal\) \{\s*this\.requireAdmin\(principal\)/);
  assert.match(source, /@RequirePermissions\("FINANCE_OPERATE", "REVENUE_CYCLE_OPERATE"\)\s*@Get\("decline-compensations"\)/);
  assert.match(source, /return this\.finance\.declineCompensations\(principal\)/);
  assert.doesNotMatch(source, /@Post\("decline-compensations/);
});
