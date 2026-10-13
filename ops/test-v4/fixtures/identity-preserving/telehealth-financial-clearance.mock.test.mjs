import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideTelehealthFinancialClearance as decide} from
  '../../../../services/api/src/modules/telehealth/telehealth-financial-clearance.engine.ts';

/** No database, payment processor or remote service. Pure synthetic clearance evidence. */
const now=new Date('2026-10-13T12:00:00Z');
const appointment={
  id:'uat-app',patientId:'uat-patient',providerId:'uat-provider',
  serviceId:'uat-service',modality:'TELEMEDICINE',status:'CONFIRMED',
};
const snapshot={
  appointmentId:appointment.id,patientId:appointment.patientId,
  providerId:appointment.providerId,serviceId:appointment.serviceId,
  modality:'TELEMEDICINE',totalMinor:10000,currency:'USD'
};
const invoice={
  id:'uat-invoice',appointmentId:appointment.id,patientId:appointment.patientId,
  providerId:appointment.providerId,currency:'USD',
  totalMinor:10000,patientResponsibilityMinor:10000,insurerResponsibilityMinor:0,
  amountPaidMinor:10000,amountRefundedMinor:0,balanceDueMinor:0,status:'PAID'
};
const receipt={
  invoiceId:invoice.id,patientId:appointment.patientId,providerId:appointment.providerId,
  amountMinor:10000,currency:'USD',
};
const card={
  now,appointment,invoice,snapshot,receipts:[receipt],pendingRefundCount:0,
  eligibility:null,coverage:null,authorization:null
};
const coverage={
  id:'uat-coverage',patientId:appointment.patientId,status:'ACTIVE',
  effectiveFrom:new Date('2025-01-01T00:00:00Z'),
  effectiveUntil:new Date('2027-12-31T23:59:59Z'),
};
const insuredInvoice={
  ...invoice,patientResponsibilityMinor:0,insurerResponsibilityMinor:10000,
  amountPaidMinor:0,balanceDueMinor:0,
};
const eligibility={
  appointmentId:appointment.id,patientId:appointment.patientId,coverageId:coverage.id,
  status:'ELIGIBLE',estimatedPatientMinor:0,estimatedInsurerMinor:10000,
  expiresAt:new Date('2026-12-01T00:00:00Z'),
};
const authorization={
  appointmentId:appointment.id,patientId:appointment.patientId,coverageId:coverage.id,
  status:'APPROVED',approvedAmountMinor:10000,
  validUntil:new Date('2026-12-01T00:00:00Z'),
};
const insured={
  ...card,invoice:insuredInvoice,receipts:[],eligibility,coverage,authorization
};
const cases=[
  ['verified patient payment',card,true,'CLEARED'],
  ['patient unpaid',{
    ...card,invoice:{...invoice,amountPaidMinor:0,balanceDueMinor:10000},
    receipts:[]
  },false,'PATIENT_PAYMENT_PENDING'],
  ['missing payment receipt',{...card,receipts:[]},false,'PATIENT_PAYMENT_UNVERIFIED'],
  ['refund pending review',{
    ...card,invoice:{...invoice,amountRefundedMinor:100}
  },false,'REFUND_REQUIRES_REVIEW'],
  ['approved insurance',insured,true,'CLEARED'],
  ['missing prior authorization',{...insured,authorization:null},
    false,'PRIOR_AUTHORIZATION_NOT_CONFIRMED'],
  ['expired coverage',{
    ...insured,coverage:{...coverage,effectiveUntil:new Date('2026-10-01T23:59:59Z')}
  },false,'COVERAGE_NOT_ACTIVE'],
  ['ineligible insurance',{
    ...insured,eligibility:{...eligibility,status:'INELIGIBLE'}
  },false,'ELIGIBILITY_NOT_CONFIRMED'],
  ['missing invoice',{...card,invoice:null},false,'BILLING_RECORD_MISSING'],
  ['unconfirmed appointment',{
    ...card,appointment:{...appointment,status:'REQUESTED'}
  },false,'APPOINTMENT_NOT_CONFIRMED'],
  ['clinic is not a telehealth clearance',{
    ...card,appointment:{...appointment,modality:'CLINIC'}
  },false,'APPOINTMENT_NOT_CONFIRMED']
];
for(const [name,evidence,cleared,reason] of cases){
  test(name,()=>{
    const result=decide(evidence);
    assert.deepEqual(result,{cleared,reason});
  });
}


test('telemedicine refuses join clearance while a refund is unresolved',()=>{
 const result=decide({...card,pendingRefundCount:1});
 assert.deepEqual(result,{cleared:false,reason:'REFUND_REQUIRES_REVIEW'});
});
