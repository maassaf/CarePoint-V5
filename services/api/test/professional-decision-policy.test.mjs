import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProfessionalDecision } from '../src/modules/scheduling/professional-decision.policy.ts';

const assigned = {
  actor: { accountId: 'doctor-account', role: 'DOCTOR' },
  provider: { id: 'doctor-1', userId: 'doctor-account', status: 'ACTIVE', class: 'DOCTOR' },
  appointment: {
    id: 'appointment-1', providerId: 'doctor-1', serviceProviderId: 'doctor-1',
    status: 'REQUESTED', professionalDecisionStatus: 'PENDING', careStarted: false,
  },
  event: null,
  request: { decision: 'ACCEPTED', idempotencyKey: 'decision-key-0001' },
};

const withChanges = (changes) => ({
  ...assigned,
  ...changes,
  actor: { ...assigned.actor, ...changes.actor },
  provider: { ...assigned.provider, ...changes.provider },
  appointment: { ...assigned.appointment, ...changes.appointment },
  request: { ...assigned.request, ...changes.request },
});

const checkDeny = (changes, reason) => {
  assert.deepEqual(evaluateProfessionalDecision(withChanges(changes)), {
    kind: 'DENY', reason,
  });
};

test('assigned active doctor can accept a provisional appointment', () => {
  assert.deepEqual(evaluateProfessionalDecision(assigned), {
    kind: 'APPLY', decision: 'ACCEPTED', reason: null,
    idempotencyKey: 'decision-key-0001',
  });
});

test('assigned active other-provider can decline with an explicit reason', () => {
  assert.deepEqual(evaluateProfessionalDecision(withChanges({
    actor: { role: 'OTHER_PROVIDER', accountId: 'lab-account' },
    provider: { id: 'lab-2', userId: 'lab-account', class: 'OTHER_PROVIDER' },
    appointment: { providerId: 'lab-2', serviceProviderId: 'lab-2' },
    request: { decision: 'DECLINED', reason: '  No available team  ' },
  })), {
    kind: 'APPLY', decision: 'DECLINED', reason: 'No available team',
    idempotencyKey: 'decision-key-0001',
  });
});

test('patient and admin cannot decide a professional appointment', () => {
  for (const role of ['PATIENT', 'ADMIN', 'SUPPORT']) {
    checkDeny({ actor: { role } }, 'NOT_PROVIDER');
  }
});

test('foreign or inactive provider cannot decide, even with an appointment ID', () => {
  checkDeny({ provider: { userId: 'other-account' } }, 'PROVIDER_MISMATCH');
  checkDeny({ appointment: { providerId: 'another-provider' } }, 'PROVIDER_MISMATCH');
  checkDeny({ provider: { status: 'SUSPENDED' } }, 'PROVIDER_INACTIVE');
  checkDeny({ provider: { status: 'DRAFT' } }, 'PROVIDER_INACTIVE');
  checkDeny({ provider: { class: 'OTHER_PROVIDER' } }, 'PROVIDER_ROLE_MISMATCH');
  checkDeny({ appointment: { serviceProviderId: 'another-provider' } }, 'SERVICE_MISMATCH');
});

test('only pending clinical work can be decided', () => {
  for (const status of ['CANCELLED', 'COMPLETED', 'NO_SHOW']) {
    checkDeny({ appointment: { status } }, 'APPOINTMENT_NOT_ACTIVE');
  }
  checkDeny({ appointment: { careStarted: true } }, 'CARE_ALREADY_STARTED');
});

test('clinical start and decision state are independent of financial confirmation', () => {
  const result = evaluateProfessionalDecision(withChanges({
    appointment: { status: 'CONFIRMED', professionalDecisionStatus: 'PENDING' },
  }));
  assert.equal(result.kind, 'APPLY');
  assert.equal(evaluateProfessionalDecision(withChanges({
    appointment: { status: 'CONFIRMED', professionalDecisionStatus: null },
  })).kind, 'APPLY', 'legacy pending care requires a real decision, never an inferred acceptance');
});

test('decline reason must be nonempty, bounded and without control characters', () => {
  checkDeny({ request: { decision: 'DECLINED', reason: '   ' } }, 'DECLINE_REASON_REQUIRED');
  checkDeny({ request: { decision: 'DECLINED', reason: 'x'.repeat(501) } }, 'REASON_INVALID');
  checkDeny({ request: { decision: 'DECLINED', reason: 'bad\u0000reason' } }, 'REASON_INVALID');
  assert.equal(evaluateProfessionalDecision(withChanges({
    request: { decision: 'DECLINED', reason: 'الطبيب غير متاح' },
  })).kind, 'APPLY');
  checkDeny({ request: { decision: 'ACCEPTED', reason: 'unexpected reason' } }, 'REASON_INVALID');
  checkDeny({ request: { decision: 'ACCEPTED', reason: 123 } }, 'REASON_INVALID');
});

test('invalid decision and replay keys are rejected before mutation', () => {
  checkDeny({ request: { decision: 'PENDING' } }, 'DECISION_INVALID');
  checkDeny({ request: { decision: 'ACCEPTED', idempotencyKey: 'short' } }, 'IDEMPOTENCY_KEY_INVALID');
  checkDeny({ request: { idempotencyKey: 'x'.repeat(129) } }, 'IDEMPOTENCY_KEY_INVALID');
});

test('exact original request replays one immutable result after decline cancelled the appointment', () => {
  const original = {
    id: 'event-1', actorAccountId: 'doctor-account', decision: 'DECLINED',
    reason: 'No available team', idempotencyKey: 'decision-key-0001',
  };
  assert.deepEqual(evaluateProfessionalDecision(withChanges({
    appointment: { status: 'CANCELLED', professionalDecisionStatus: 'DECLINED' },
    event: original,
    request: { decision: 'DECLINED', reason: ' No available team ' },
  })), { kind: 'REPLAY', eventId: 'event-1' });
});

test('conflicting retries never rewrite a terminal clinical decision', () => {
  const original = {
    id: 'event-1', actorAccountId: 'doctor-account', decision: 'ACCEPTED',
    reason: null, idempotencyKey: 'decision-key-0001',
  };
  checkDeny({ event: original, request: { decision: 'DECLINED', reason: 'Unavailable' } }, 'DECISION_CONFLICT');
  checkDeny({ event: original, request: { idempotencyKey: 'different-key-999' } }, 'DECISION_CONFLICT');
  checkDeny({ event: original, actor: { accountId: 'foreign-account' } }, 'PROVIDER_MISMATCH');
});

test('state drift without an immutable event cannot be overwritten', () => {
  checkDeny({ appointment: { professionalDecisionStatus: 'ACCEPTED' } }, 'DECISION_CONFLICT');
  checkDeny({ appointment: { professionalDecisionStatus: 'DECLINED' } }, 'DECISION_CONFLICT');
});

test('an immutable event with mismatched appointment state cannot be silently replayed', () => {
  checkDeny({
    event: {
      id: 'event-with-bad-state', actorAccountId: 'doctor-account',
      decision: 'ACCEPTED', reason: null, idempotencyKey: 'decision-key-0001',
    },
    appointment: { professionalDecisionStatus: 'PENDING' },
  }, 'DECISION_CONFLICT');
});
