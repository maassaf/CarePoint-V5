import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCareStart } from '../src/modules/scheduling/care-start-eligibility.policy.ts';

const initial = {
  action: 'CLINIC_START',
  appointment: {
    id: 'care-1', status: 'CONFIRMED', modality: 'CLINIC',
    professionalDecisionStatus: 'ACCEPTED',
  },
  financialClearance: { cleared: true, reason: 'CLEARED' },
  modalityRequirements: { satisfied: true, reason: 'READY' },
  enforceProfessionalAcceptance: true,
};

function input(overrides = {}) {
  return {
    ...initial, ...overrides,
    appointment: { ...initial.appointment, ...overrides.appointment },
    financialClearance: { ...initial.financialClearance, ...overrides.financialClearance },
    modalityRequirements: Object.hasOwn(overrides, 'modalityRequirements') && overrides.modalityRequirements === undefined
      ? undefined : { ...initial.modalityRequirements, ...overrides.modalityRequirements },
  };
}

function denied(overrides, reason) {
  assert.deepEqual(evaluateCareStart(input(overrides)), {
    appointmentId: 'care-1', allowed: false, reason,
  });
}

test('CONFIRMED and PAID is never enough while professional acceptance is PENDING', () => {
  denied({ appointment: { professionalDecisionStatus: 'PENDING' } }, 'PROFESSIONAL_ACCEPTANCE_PENDING');
  denied({ appointment: { professionalDecisionStatus: null } }, 'PROFESSIONAL_ACCEPTANCE_PENDING');
});

test('DECLINED always denies clinical start regardless of apparent financial success', () => {
  denied({ appointment: { professionalDecisionStatus: 'DECLINED' } }, 'PROFESSIONAL_DECLINED');
  denied({ appointment: { status: 'CANCELLED', professionalDecisionStatus: 'DECLINED' } }, 'PROFESSIONAL_DECLINED');
});

test('an accepted but unpaid or refundable appointment is still blocked', () => {
  denied({ financialClearance: { cleared: false, reason: 'PATIENT_PAYMENT_PENDING' } }, 'PATIENT_PAYMENT_PENDING');
  denied({ financialClearance: { cleared: false, reason: 'REFUND_REQUIRES_REVIEW' } }, 'REFUND_REQUIRES_REVIEW');
});

test('only an accepted, financially cleared, modality-ready appointment starts care', () => {
  assert.deepEqual(evaluateCareStart(initial), { appointmentId: 'care-1', allowed: true, reason: 'CLEARED' });
  assert.deepEqual(evaluateCareStart(input({
    action: 'VIDEO_JOIN', appointment: { modality: 'TELEMEDICINE' },
  })), { appointmentId: 'care-1', allowed: true, reason: 'CLEARED' });
  assert.deepEqual(evaluateCareStart(input({
    action: 'HOME_ARRIVAL', appointment: { modality: 'HOME_VISIT' },
  })), { appointmentId: 'care-1', allowed: true, reason: 'CLEARED' });
});

test('modality mismatch or unverified checks can never authorize a start', () => {
  denied({ action: 'VIDEO_JOIN' }, 'MODALITY_MISMATCH');
  denied({ action: 'HOME_ARRIVAL' }, 'MODALITY_MISMATCH');
  denied({ action: 'OTHER_START' }, 'ACTION_INVALID');
  denied({ modalityRequirements: { satisfied: false, reason: 'CONSENT_REQUIRED' } }, 'CONSENT_REQUIRED');
  denied({ modalityRequirements: { satisfied: false, reason: 'WINDOW_CLOSED' } }, 'WINDOW_CLOSED');
  denied({ modalityRequirements: { satisfied: undefined, reason: 'READY' } }, 'MODALITY_REQUIREMENTS_UNVERIFIED');
  denied({ modalityRequirements: undefined }, 'MODALITY_REQUIREMENTS_UNVERIFIED');
  denied({ modalityRequirements: { satisfied: true, reason: 'CONSENT_REQUIRED' } }, 'MODALITY_REQUIREMENTS_UNVERIFIED');
  denied({ financialClearance: { cleared: true, reason: 'PATIENT_PAYMENT_PENDING' } }, 'FINANCIAL_CLEARANCE_UNVERIFIED');
});

test('cancelled, ended, requested and historical appointments do not start care', () => {
  for (const status of ['CANCELLED', 'COMPLETED', 'NO_SHOW', 'REQUESTED', 'ENDED']) {
    denied({ appointment: { status } }, 'APPOINTMENT_NOT_CONFIRMED');
  }
});

test('a V4-only disabled flag preserves legacy eligible starts without fabricating acceptance', () => {
  assert.deepEqual(evaluateCareStart(input({
    appointment: { professionalDecisionStatus: null }, enforceProfessionalAcceptance: false,
  })), { appointmentId: 'care-1', allowed: true, reason: 'CLEARED' });
  denied({
    appointment: { professionalDecisionStatus: 'DECLINED' }, enforceProfessionalAcceptance: false,
  }, 'PROFESSIONAL_DECLINED');
  denied({
    financialClearance: { cleared: false, reason: 'PATIENT_PAYMENT_PENDING' },
    enforceProfessionalAcceptance: false,
  }, 'PATIENT_PAYMENT_PENDING');
});
