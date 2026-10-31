import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProfessionalDecisionBody } from '../src/modules/scheduling/dto/professional-decision.dto.ts';

const key = 'carepoint-profacc-dto-0001';
const rejects400 = (body, code) => assert.throws(() => parseProfessionalDecisionBody(body), (error) => {
  assert.equal(error.getStatus(), 400);
  if (code) assert.match(error.message, new RegExp(code));
  return true;
});

test('acceptance parses without a reason or injected provider identity', () => {
  assert.deepEqual(parseProfessionalDecisionBody({ decision: 'ACCEPTED', idempotencyKey: key }), {
    decision: 'ACCEPTED', idempotencyKey: key,
  });
});

test('decline requires and normalizes its reason', () => {
  assert.deepEqual(parseProfessionalDecisionBody({ decision: 'DECLINED', idempotencyKey: key, reason: '  Clinic closed  ' }), {
    decision: 'DECLINED', idempotencyKey: key, reason: 'Clinic closed',
  });
  rejects400({ decision: 'DECLINED', idempotencyKey: key }, 'DECLINE_REASON_REQUIRED');
  rejects400({ decision: 'DECLINED', idempotencyKey: key, reason: null }, 'DECLINE_REASON_REQUIRED');
  rejects400({ decision: 'DECLINED', idempotencyKey: key, reason: '  ' }, 'DECLINE_REASON_REQUIRED');
});

test('strict DTO rejects malformed JSON shapes and unexpected fields', () => {
  rejects400(null, 'DECISION_PAYLOAD_INVALID');
  rejects400([], 'DECISION_PAYLOAD_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: key, providerId: 'other' }, 'DECISION_PAYLOAD_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: key, actorAccountId: 'admin' }, 'DECISION_PAYLOAD_INVALID');
});

test('status and idempotency key are exact and bounded', () => {
  rejects400({ decision: 'CONFIRMED', idempotencyKey: key }, 'DECISION_INVALID');
  rejects400({ decision: 'accepted', idempotencyKey: key }, 'DECISION_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: 'x' }, 'IDEMPOTENCY_KEY_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: ` ${key}` }, 'IDEMPOTENCY_KEY_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: 'x'.repeat(129) }, 'IDEMPOTENCY_KEY_INVALID');
});

test('no unbounded or control-character reason reaches clinical audit', () => {
  rejects400({ decision: 'DECLINED', idempotencyKey: key, reason: 'x'.repeat(501) }, 'REASON_INVALID');
  rejects400({ decision: 'DECLINED', idempotencyKey: key, reason: 'bad\nline' }, 'REASON_INVALID');
  rejects400({ decision: 'ACCEPTED', idempotencyKey: key, reason: 'No' }, 'REASON_INVALID');
  rejects400({ decision: 'DECLINED', idempotencyKey: key, reason: 15 }, 'REASON_INVALID');
});
