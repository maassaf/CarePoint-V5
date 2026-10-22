import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decideScheduledCareFinancialClearance,
  decideTelehealthFinancialClearance,
} from '../src/modules/telehealth/telehealth-financial-clearance.engine.ts';

// Characterization only: these tests document the pre-acceptance finance gate.
// Independent clinician acceptance is introduced and tested by later tasks.
const now = new Date('2026-10-23T09:00:00.000Z');

function evidence({ modality = 'TELEMEDICINE', total = 15_500, insurer = 0 } = {}) {
  const patient = total - insurer;
  const appointment = {
    id: 'synthetic-profacc-appointment',
    patientId: 'synthetic-patient',
    providerId: 'synthetic-provider',
    serviceId: 'synthetic-cardiology',
    modality,
    status: 'CONFIRMED',
  };
  const invoice = {
    id: 'synthetic-invoice',
    appointmentId: appointment.id,
    patientId: appointment.patientId,
    providerId: appointment.providerId,
    currency: 'SAR',
    totalMinor: total,
    patientResponsibilityMinor: patient,
    insurerResponsibilityMinor: insurer,
    amountPaidMinor: patient,
    amountRefundedMinor: 0,
    balanceDueMinor: 0,
    status: 'PAID',
  };
  return {
    appointment,
    snapshot: {
      appointmentId: appointment.id,
      patientId: appointment.patientId,
      providerId: appointment.providerId,
      serviceId: appointment.serviceId,
      modality,
      totalMinor: total,
      currency: 'SAR',
    },
    invoice,
    receipts: patient > 0 ? [{
      invoiceId: invoice.id,
      patientId: appointment.patientId,
      providerId: appointment.providerId,
      amountMinor: patient,
      currency: 'SAR',
    }] : [],
    pendingRefundCount: 0,
    coverage: insurer > 0 ? {
      id: 'synthetic-coverage',
      patientId: appointment.patientId,
      status: 'ACTIVE',
      effectiveFrom: new Date('2026-01-01T00:00:00Z'),
      effectiveUntil: new Date('2027-01-01T00:00:00Z'),
    } : null,
    eligibility: insurer > 0 ? {
      appointmentId: appointment.id,
      coverageId: 'synthetic-coverage',
      patientId: appointment.patientId,
      status: 'ELIGIBLE',
      estimatedPatientMinor: patient,
      estimatedInsurerMinor: insurer,
      expiresAt: new Date('2026-10-24T00:00:00Z'),
    } : null,
    authorization: insurer > 0 ? {
      appointmentId: appointment.id,
      coverageId: 'synthetic-coverage',
      patientId: appointment.patientId,
      status: 'APPROVED',
      approvedAmountMinor: insurer,
      validUntil: new Date('2026-10-24T00:00:00Z'),
    } : null,
    now,
  };
}

test('baseline card: 155.00 SAR settled by one patient receipt', () => {
  const e = evidence();
  assert.equal(e.invoice.patientResponsibilityMinor, 15_500);
  assert.deepEqual(e.receipts.map(r => r.amountMinor), [15_500]);
  assert.deepEqual(decideTelehealthFinancialClearance(e), { cleared: true, reason: 'CLEARED' });
});

test('baseline full insurance: 155.00 SAR insurer, zero copay and no patient receipt', () => {
  const e = evidence({ insurer: 15_500 });
  assert.equal(e.invoice.patientResponsibilityMinor, 0);
  assert.deepEqual(e.receipts, []);
  assert.deepEqual(decideTelehealthFinancialClearance(e), { cleared: true, reason: 'CLEARED' });
});

test('baseline 70/30: 170.00 SAR total, 119.00 insurer and 51.00 patient', () => {
  const e = evidence({ total: 17_000, insurer: 11_900 });
  assert.equal(e.invoice.patientResponsibilityMinor, 5_100);
  assert.deepEqual(e.receipts.map(r => r.amountMinor), [5_100]);
  assert.deepEqual(decideTelehealthFinancialClearance(e), { cleared: true, reason: 'CLEARED' });
});

test('baseline financing never confirms a REQUESTED appointment by itself', () => {
  const e = evidence({ insurer: 15_500 });
  e.appointment.status = 'REQUESTED';
  assert.deepEqual(decideTelehealthFinancialClearance(e), {
    cleared: false, reason: 'APPOINTMENT_NOT_CONFIRMED',
  });
});

test('baseline unpaid balance and unresolved refund both deny clearance', () => {
  const unpaid = evidence();
  unpaid.invoice.amountPaidMinor = 10_500;
  unpaid.invoice.balanceDueMinor = 5_000;
  unpaid.receipts[0].amountMinor = 10_500;
  assert.deepEqual(decideTelehealthFinancialClearance(unpaid), {
    cleared: false, reason: 'PATIENT_PAYMENT_PENDING',
  });
  const pendingRefund = evidence();
  pendingRefund.pendingRefundCount = 1;
  assert.deepEqual(decideTelehealthFinancialClearance(pendingRefund), {
    cleared: false, reason: 'REFUND_REQUIRES_REVIEW',
  });
});

test('baseline clinic and home share finance policy but cannot obtain a video-room clearance', () => {
  for (const modality of ['CLINIC', 'HOME_VISIT']) {
    const e = evidence({ modality, insurer: 15_500 });
    assert.deepEqual(decideScheduledCareFinancialClearance(e), { cleared: true, reason: 'CLEARED' });
    assert.deepEqual(decideTelehealthFinancialClearance(e), {
      cleared: false, reason: 'APPOINTMENT_NOT_CONFIRMED',
    });
  }
});

test('baseline insufficient authorization blocks insured clinic and home service financing', () => {
  for (const modality of ['CLINIC', 'HOME_VISIT']) {
    const e = evidence({ modality, total: 17_000, insurer: 11_900 });
    e.authorization.approvedAmountMinor = 11_899;
    assert.deepEqual(decideScheduledCareFinancialClearance(e), {
      cleared: false, reason: 'PRIOR_AUTHORIZATION_NOT_CONFIRMED',
    });
  }
});
