import test from 'node:test';
import assert from 'node:assert/strict';
import { presentProfessionalAppointment, summarizeProfessionalCompensation } from '../src/modules/scheduling/professional-decision.read.ts';

const row = { id: 'apt-1', status: 'CONFIRMED', professionalDecisionStatus: 'ACCEPTED', modality: 'CLINIC' };
const financialClearance = { cleared: true, reason: 'CLEARED' };

test('agenda DTO keeps booking status separate from professional and financial decisions', () => {
  const presented = presentProfessionalAppointment(row, {
    actorAccountId: 'doctor-1', decidedAt: new Date('2026-10-23T12:00:00Z'),
  }, financialClearance, []);
  assert.equal(presented.status, 'CONFIRMED');
  assert.equal(presented.professionalDecisionStatus, 'ACCEPTED');
  assert.equal(presented.professionalDecidedBy, 'doctor-1');
  assert.equal(presented.professionalDecidedAt.toISOString(), '2026-10-23T12:00:00.000Z');
  assert.deepEqual(presented.financialClearance, financialClearance);
  assert.equal(presented.compensationStatus, null);
  assert.equal('canStartCare' in presented, false, 'Task 5 owns the server derived care start eligibility');
});

test('legacy appointments never acquire an invented professional acceptance', () => {
  const presented = presentProfessionalAppointment({ ...row, professionalDecisionStatus: null }, null,
    { cleared: false, reason: 'PATIENT_PAYMENT_PENDING' }, []);
  assert.equal(presented.professionalDecisionStatus, null);
  assert.equal(presented.professionalDecidedAt, null);
  assert.equal(presented.professionalDecidedBy, null);
  assert.equal(presented.financialClearance.cleared, false);
});

test('compensation aggregate preserves partial failures and does not pretend refunds settled', () => {
  assert.equal(summarizeProfessionalCompensation([]), null);
  assert.equal(summarizeProfessionalCompensation([{ status: 'PENDING' }]), 'PENDING');
  assert.equal(summarizeProfessionalCompensation([{ status: 'FAILED' }]), 'FAILED');
  assert.equal(summarizeProfessionalCompensation([{ status: 'SUCCEEDED' }]), 'SUCCEEDED');
  assert.equal(summarizeProfessionalCompensation([{ status: 'SUCCEEDED' }, { status: 'PENDING' }]), 'PARTIAL');
  assert.equal(summarizeProfessionalCompensation([{ status: 'SUCCEEDED' }, { status: 'FAILED' }]), 'PARTIAL');
  assert.equal(summarizeProfessionalCompensation([{ status: 'FAILED' }, { status: 'PENDING' }]), 'FAILED');
});

test('patient/provider read DTO reveals no immutable decision id or gateway payment identifiers', () => {
  const out = presentProfessionalAppointment(row, { actorAccountId: 'doctor-1', decidedAt: new Date() },
    { cleared: false, reason: 'REFUND_REQUIRES_REVIEW' }, [{ status: 'FAILED', sourceRef: 'private-gateway-ref' }]);
  assert.equal(out.compensationStatus, 'FAILED');
  assert.equal('sourceRef' in out, false);
  assert.equal('decisionEventId' in out, false);
});
