import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateProfessionalDecision } from '../src/modules/scheduling/professional-decision.policy.ts';
import { persistProfessionalDecision, runSerializableDecisionWithRetry } from '../src/modules/scheduling/professional-decision.transaction.ts';

const doctor = { accountId: 'doctor-user', role: 'DOCTOR' };
const lab = { accountId: 'lab-user', role: 'OTHER_PROVIDER' };
const request = (decision, reason) => ({
  decision, idempotencyKey: `decision-${decision.toLowerCase()}-0001`, ...(reason === undefined ? {} : { reason }),
});

function fixture(overrides = {}) {
  const state = {
    provider: { id: 'provider-1', userId: doctor.accountId, class: 'DOCTOR', status: 'ACTIVE' },
    appointment: {
      id: 'appointment-1', providerId: 'provider-1', serviceId: 'service-1', slotId: 'slot-1',
      startsAt: new Date('2026-11-10T10:00:00Z'), endsAt: new Date('2026-11-10T11:00:00Z'),
      status: 'CONFIRMED', professionalDecisionStatus: 'PENDING',
    },
    service: { id: 'service-1', providerId: 'provider-1' },
    slot: { id: 'slot-1', bookedCount: 1, version: 1 },
    session: null, workflow: null, event: null, jobs: [], audits: [],
    invoice: null, intents: [], refunds: [], authorizations: [],
    calls: { update: 0, slotRelease: 0, eventCreate: 0, jobCreate: 0, audit: 0, lock: [] },
    ...overrides,
  };
  const tx = {
    $queryRaw: async (strings, ...values) => {
      state.calls.lock.push({ sql: strings.join('?'), values });
      return [{ id: values[0] }];
    },
    provider: { findUnique: async ({ where }) => state.provider?.userId === where.userId ? state.provider : null },
    appointment: {
      findUnique: async ({ where }) => state.appointment?.id === where.id ? { ...state.appointment, service: state.service } : null,
      updateMany: async ({ where, data }) => {
        const a = state.appointment;
        if (a?.id !== where.id || !where.status.in.includes(a.status)
            || where.professionalDecisionStatus !== a.professionalDecisionStatus) return { count: 0 };
        state.calls.update++;
        Object.assign(a, data);
        return { count: 1 };
      },
    },
    appointmentProfessionalDecisionEvent: {
      findUnique: async ({ where }) => state.event?.appointmentId === where.appointmentId ? state.event : null,
      create: async ({ data }) => {
        state.calls.eventCreate++;
        state.event = { id: 'event-1', decidedAt: new Date('2026-10-23T12:00:00Z'), ...data };
        return state.event;
      },
    },
    availabilitySlot: { updateMany: async ({ where }) => {
      if (state.slot && state.slot.id === where.id && state.slot.bookedCount > 0) {
        state.calls.slotRelease++;
        state.slot.bookedCount--;
        state.slot.version++;
        return { count: 1 };
      }
      return { count: 0 };
    } },
    telehealthSession: { findUnique: async () => state.session },
    providerWorkflowEvent: { findFirst: async () => state.workflow },
    invoice: { findUnique: async () => state.invoice },
    paymentIntent: { findMany: async ({ where }) => state.intents.filter(x => x.invoiceId === where.invoiceId && x.status === where.status) },
    paymentRefund: { findMany: async ({ where }) => state.refunds.filter(x => x.paymentIntentId === where.paymentIntentId && x.status === where.status) },
    priorAuthorization: { findMany: async () => state.authorizations.filter(x => x.status === 'APPROVED') },
    professionalDeclineCompensationJob: { create: async ({ data }) => {
      state.calls.jobCreate++;
      const job = { id: `job-${state.jobs.length + 1}`, ...data };
      state.jobs.push(job);
      return job;
    }, count: async ({ where }) => state.jobs.filter(j => j.decisionEventId === where.decisionEventId).length },
  };
  const audit = {
    reserveIntegrityChainForSerializableTransaction: async () => state.audits.push({ action: 'RESERVE_CHAIN' }),
    writeClinicalInTransaction: async (_, data) => { state.calls.audit++; state.audits.push(data); },
  };
  const decide = (actor = doctor, input = request('ACCEPTED')) =>
    persistProfessionalDecision(tx, audit, evaluateProfessionalDecision, 'appointment-1', actor, input,
      new Date('2026-10-23T12:00:00Z'));
  return { state, tx, audit, decide };
}

test('assigned active doctor accepts once and records a single immutable event and clinical audit', async () => {
  const { state, decide } = fixture();
  const result = await decide();
  assert.equal(result.professionalDecisionStatus, 'ACCEPTED');
  assert.equal(result.appointmentStatus, 'CONFIRMED');
  assert.equal(result.replayed, false);
  assert.equal(state.calls.update, 1);
  assert.equal(state.calls.eventCreate, 1);
  assert.equal(state.calls.audit, 1);
  assert.equal(state.calls.jobCreate, 0);
  assert.equal(state.slot.bookedCount, 1);
  assert.equal(state.audits[0].action, 'RESERVE_CHAIN');
  assert.match(state.calls.lock[0].sql, /Appointment.*FOR UPDATE/);
});

test('assigned lab provider may decline and releases the slot exactly once', async () => {
  const { state, decide } = fixture({ provider: { id: 'provider-1', userId: lab.accountId, class: 'OTHER_PROVIDER', status: 'ACTIVE' } });
  const result = await decide(lab, request('DECLINED', 'No staff available'));
  assert.equal(result.professionalDecisionStatus, 'DECLINED');
  assert.equal(result.appointmentStatus, 'CANCELLED');
  assert.equal(state.appointment.cancellationReason, 'PROFESSIONAL_DECLINED');
  assert.equal(state.slot.bookedCount, 0);
  assert.equal(state.calls.slotRelease, 1);
  assert.equal(state.calls.jobCreate, 0, 'unpaid booking creates no invented refund');
});

test('exact retry after a decline returns the original result without repeating effects', async () => {
  const { state, decide } = fixture();
  const input = request('DECLINED', 'Doctor unavailable');
  const first = await decide(doctor, input);
  const second = await decide(doctor, input);
  assert.deepEqual(second, { ...first, replayed: true });
  assert.deepEqual([state.calls.update, state.calls.slotRelease, state.calls.eventCreate, state.calls.audit], [1, 1, 1, 1]);
});

test('opposite or reused-key contradictory retry is a conflict', async () => {
  const { decide, state } = fixture();
  await decide();
  await assert.rejects(decide(doctor, request('DECLINED', 'Conflicting')), e => e.code === 'DECISION_CONFLICT');
  assert.equal(state.calls.eventCreate, 1);
});

test('other provider, patient and inactive assigned provider cannot change state', async () => {
  const f = fixture();
  await assert.rejects(f.decide(lab), e => e.code === 'PROVIDER_MISMATCH');
  await assert.rejects(f.decide({ accountId: 'patient-1', role: 'PATIENT' }), e => e.code === 'NOT_PROVIDER');
  f.state.provider.status = 'SUSPENDED';
  await assert.rejects(f.decide(), e => e.code === 'PROVIDER_INACTIVE');
  assert.equal(f.state.calls.update, 0);
});

test('cancelled and already started appointments cannot be decided', async () => {
  for (const override of [
    { appointment: { ...fixture().state.appointment, status: 'CANCELLED' } },
    { session: { status: 'ACTIVE', startedAt: new Date(), endedAt: null } },
    { workflow: { id: 'arrival-evidence' } },
    { appointment: { ...fixture().state.appointment, endsAt: new Date('2026-10-22T00:00:00Z') } },
  ]) {
    const { decide, state } = fixture(override);
    await assert.rejects(decide(), e => ['APPOINTMENT_NOT_ACTIVE', 'CARE_ALREADY_STARTED'].includes(e.code));
    assert.equal(state.calls.eventCreate, 0);
  }
});

test('missing decline reason and stale conditional update cannot create an event', async () => {
  const a = fixture();
  await assert.rejects(a.decide(doctor, request('DECLINED')), e => e.code === 'DECLINE_REASON_REQUIRED');
  assert.equal(a.state.calls.eventCreate, 0);
  const b = fixture();
  b.tx.appointment.updateMany = async () => ({ count: 0 });
  await assert.rejects(b.decide(), e => e.code === 'DECISION_CONFLICT');
  assert.equal(b.state.calls.eventCreate, 0);
});

test('malformed decision payload is a controlled rejection, not an unhandled server error', async () => {
  const { state, decide } = fixture();
  await assert.rejects(decide(doctor, null), e => e.code === 'DECISION_INVALID');
  assert.equal(state.calls.eventCreate, 0);
});

test('captured card payment creates one compensating job for its real charge', async () => {
  const invoice = { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 15500, amountRefundedMinor: 0 };
  const intents = [{ id: 'card-charge-1', invoiceId: 'invoice-1', status: 'SUCCEEDED', currency: 'SAR', amountMinor: 15500 }];
  const { state, decide } = fixture({ invoice, intents });
  await decide(doctor, request('DECLINED', 'Unavailable'));
  assert.deepEqual(state.jobs.map(({sourceKind,sourceRef,amountMinor,currency,status}) =>
    ({sourceKind,sourceRef,amountMinor,currency,status})), [{
      sourceKind: 'CARD_PAYMENT', sourceRef: 'card-charge-1', amountMinor: 15500,
      currency: 'SAR', status: 'PENDING',
    }]);
});

test('approved zero-copay insurance creates insurer job without card charge', async () => {
  const { state, decide } = fixture({
    invoice: { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 0, amountRefundedMinor: 0 },
    authorizations: [{ id: 'auth-1', status: 'APPROVED', approvedAmountMinor: 15500 }],
  });
  await decide(doctor, request('DECLINED', 'Unavailable'));
  assert.deepEqual(state.jobs.map(j => [j.sourceKind, j.amountMinor]), [['INSURANCE_AUTHORIZATION', 15500]]);
});

test('mixed insurance 70/30 creates one job for each independent source', async () => {
  const { state, decide } = fixture({
    invoice: { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 5100, amountRefundedMinor: 0 },
    intents: [{ id: 'copay-1', invoiceId: 'invoice-1', status: 'SUCCEEDED', currency: 'SAR', amountMinor: 5100 }],
    authorizations: [{ id: 'auth-1', status: 'APPROVED', approvedAmountMinor: 11900 }],
  });
  const input = request('DECLINED', 'Unavailable');
  const first = await decide(doctor, input);
  const replay = await decide(doctor, input);
  assert.deepEqual(replay, { ...first, replayed: true });
  assert.deepEqual(state.jobs.map(j => [j.sourceKind, j.amountMinor]).sort(),
    [['CARD_PAYMENT', 5100], ['INSURANCE_AUTHORIZATION', 11900]]);
});

test('fully refunded card charge does not create an additional refund job', async () => {
  const { state, decide } = fixture({
    invoice: { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 15500, amountRefundedMinor: 15500 },
    intents: [{ id: 'charge-1', invoiceId: 'invoice-1', status: 'SUCCEEDED', currency: 'SAR', amountMinor: 15500 }],
    refunds: [{ id: 'refund-1', paymentIntentId: 'charge-1', amountMinor: 15500, status: 'SUCCEEDED' }],
  });
  await decide(doctor, request('DECLINED', 'Unavailable'));
  assert.equal(state.jobs.length, 0);
});

test('unreconciled captured amount creates a failed exception job, never a false success', async () => {
  const { state, decide } = fixture({
    invoice: { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 5100, amountRefundedMinor: 0 },
  });
  await decide(doctor, request('DECLINED', 'Unavailable'));
  assert.equal(state.jobs.length, 1);
  assert.equal(state.jobs[0].status, 'FAILED');
  assert.equal(state.jobs[0].sourceKind, 'UNMATCHED_FINANCIAL_EXPOSURE');
  assert.equal(state.jobs[0].lastErrorCode, 'UNMATCHED_CAPTURED_FUNDS');
});

test('unknown approved insurance amount remains FAILED and cannot imply a reversal', async () => {
  const { state, decide } = fixture({
    invoice: { id: 'invoice-1', currency: 'SAR', amountPaidMinor: 0, amountRefundedMinor: 0 },
    authorizations: [{ id: 'auth-1', status: 'APPROVED', approvedAmountMinor: null }],
  });
  await decide(doctor, request('DECLINED', 'Unavailable'));
  assert.equal(state.jobs.length, 1);
  assert.equal(state.jobs[0].status, 'FAILED');
  assert.equal(state.jobs[0].lastErrorCode, 'AUTH_AMOUNT_UNKNOWN');
});

test('insurance authorization without an invoice uses the published service currency, never a guessed SAR', async () => {
  const { state, decide } = fixture({
    service: { id: 'service-1', providerId: 'provider-1', currency: 'USD' },
    authorizations: [{ id: 'auth-1', status: 'APPROVED', approvedAmountMinor: 10000 }],
  });
  await decide(doctor, request('DECLINED', 'No clinician'));
  assert.equal(state.jobs[0].currency, 'USD');
});

test('serialization conflict retries the entire short transaction up to three times', async () => {
  let attempts = 0;
  const result = await runSerializableDecisionWithRetry(async () => {
    attempts++;
    if (attempts < 3) throw Object.assign(new Error('serializable retry'), { code: 'P2034' });
    return 'success';
  });
  assert.equal(result, 'success');
  assert.equal(attempts, 3);
});

test('a fourth serialization failure propagates, while non-retryable errors fail immediately', async () => {
  let attempts = 0;
  await assert.rejects(runSerializableDecisionWithRetry(async () => {
    attempts++;
    throw Object.assign(new Error('serialization'), { code: 'P2034' });
  }), e => e.code === 'P2034');
  assert.equal(attempts, 3);

  attempts = 0;
  await assert.rejects(runSerializableDecisionWithRetry(async () => {
    attempts++;
    throw Object.assign(new Error('unique decision'), { code: 'P2002' });
  }), e => e.code === 'P2002');
  assert.equal(attempts, 1);
});
