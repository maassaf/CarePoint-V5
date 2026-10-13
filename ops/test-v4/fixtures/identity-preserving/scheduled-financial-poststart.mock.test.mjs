import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decideScheduledCareFinancialClearance as decide} from
  '../../../../services/api/src/modules/telehealth/telehealth-financial-clearance.engine.ts';

// Entirely synthetic snapshots; no payments, network, DB, clinical actors or clocks.
const now=new Date('2026-10-13T12:00:00Z');
const a={id:'uat-fixture',patientId:'synthetic-patient',providerId:'synthetic-clinician',
 serviceId:'synthetic-service',modality:'CLINIC',status:'CONFIRMED'};
const s={appointmentId:a.id,patientId:a.patientId,providerId:a.providerId,
 serviceId:a.serviceId,modality:a.modality,currency:'USD',totalMinor:10000};
const i={id:'synthetic-invoice',appointmentId:a.id,patientId:a.patientId,
 providerId:a.providerId,currency:'USD',totalMinor:10000,patientResponsibilityMinor:10000,
 insurerResponsibilityMinor:0,amountPaidMinor:10000,amountRefundedMinor:0,
 balanceDueMinor:0,status:'PAID'};
const r={invoiceId:i.id,patientId:a.patientId,providerId:a.providerId,
 currency:'USD',amountMinor:10000};
const base={now,appointment:a,snapshot:s,invoice:i,
 receipts:[r],pendingRefundCount:0,coverage:null,eligibility:null,authorization:null};
const cov={id:'uat-coverage',patientId:a.patientId,status:'ACTIVE',
 effectiveFrom:new Date('2026-01-01T00:00:00Z'),
 effectiveUntil:new Date('2027-10-12T00:00:00Z')};
const insured={
 ...base,
 invoice:{...i,patientResponsibilityMinor:0,insurerResponsibilityMinor:10000,
 amountPaidMinor:0,balanceDueMinor:0},
 receipts:[],coverage:cov,
 eligibility:{appointmentId:a.id,coverageId:cov.id,patientId:a.patientId,
  status:'ELIGIBLE',estimatedPatientMinor:0,estimatedInsurerMinor:10000,
  expiresAt:new Date('2026-12-31T00:00:00Z')},
 authorization:{appointmentId:a.id,coverageId:cov.id,patientId:a.patientId,
  status:'APPROVED',approvedAmountMinor:10000,
  validUntil:new Date('2026-12-31T00:00:00Z')},
};
function expectClear(data,name){
 assert.deepEqual(decide(data),{cleared:true,reason:'CLEARED'},name);
}
function expectBlocked(data,reason,name){
 assert.deepEqual(decide(data),{cleared:false,reason},name);
}

test('paid clinic: a subsequent successful refund revokes further clearance',()=>{
 expectClear(base,'original audited start');
 expectBlocked({...base,invoice:{...i,amountRefundedMinor:10000,status:'REFUNDED'}},
  'INVOICE_NOT_PAYABLE','after full refund');
});
test('paid clinic: even partial refund without invoice close requires manual review',()=>{
 expectClear(base,'original audited start');
 expectBlocked({...base,invoice:{...i,amountRefundedMinor:100,status:'PAID'}},
  'REFUND_REQUIRES_REVIEW','after partial refund');
});
test('paid clinic: reversal into open balance cannot remain cleared',()=>{
 expectClear(base,'original audited start');
 expectBlocked({...base,invoice:{...i,amountPaidMinor:0,balanceDueMinor:10000,status:'OPEN'},receipts:[]},
  'PATIENT_PAYMENT_PENDING','after failed settlement reversal');
});
test('paid clinic: receipt removed without changing invoice is not verified',()=>{
 expectClear(base,'original audited start');
 expectBlocked({...base,receipts:[]},'PATIENT_PAYMENT_UNVERIFIED','lost payment evidence');
});
test('paid clinic: replaced receipt with another patient is not verified',()=>{
 expectClear(base,'original audited start');
 expectBlocked({...base,receipts:[{...r,patientId:'not-synthetic-patient'}]},
  'PATIENT_PAYMENT_UNVERIFIED','ownership mismatch');
});
test('insured clinic: expired policy revokes the previously eligible coverage',()=>{
 expectClear(insured,'initial eligible state');
 expectBlocked({...insured,coverage:{...cov,effectiveUntil:new Date('2026-10-01T00:00:00Z')}},
  'COVERAGE_NOT_ACTIVE','after expiration');
});
test('insured clinic: inactivated policy revokes eligibility',()=>{
 expectClear(insured,'initial eligible state');
 expectBlocked({...insured,coverage:{...cov,status:'INACTIVE'}},
  'COVERAGE_NOT_ACTIVE','after insurance deactivation');
});
test('insured clinic: expired eligibility is not sufficient even with approved authorization',()=>{
 expectClear(insured,'initial eligible state');
 expectBlocked({...insured,eligibility:{...insured.eligibility,expiresAt:new Date('2026-10-13T11:00:00Z')}},
  'ELIGIBILITY_NOT_CONFIRMED','after eligibility expiry');
});
test('insured clinic: rejected authorization revokes prior clearance',()=>{
 expectClear(insured,'initial eligible state');
 expectBlocked({...insured,authorization:{...insured.authorization,status:'REJECTED'}},
  'PRIOR_AUTHORIZATION_NOT_CONFIRMED','after authorization rejection');
});
test('insured clinic: amount reduced below insurer share revokes clearance',()=>{
 expectClear(insured,'initial eligible state');
 expectBlocked({...insured,authorization:{...insured.authorization,approvedAmountMinor:7500}},
  'PRIOR_AUTHORIZATION_NOT_CONFIRMED','after authorization reduction');
});
test('fully settled clinic: cancelled appointment cannot start or resume clinical changes',()=>{
 expectClear(base,'original eligible state');
 expectBlocked({...base,appointment:{...a,status:'CANCELLED'}},
  'APPOINTMENT_NOT_CONFIRMED','after cancellation');
});
test('zero-price clinic: explicit zero amount remains permissible without receipt',()=>{
 const zero={...base,snapshot:{...s,totalMinor:0},
  invoice:{...i,totalMinor:0,patientResponsibilityMinor:0,amountPaidMinor:0,balanceDueMinor:0},
  receipts:[]};
 expectClear(zero,'true zero-price booked service');
 expectBlocked({...zero,invoice:{...zero.invoice,status:'VOID'}},'INVOICE_NOT_PAYABLE','after voiding');
});
test('paid home visit: subsequent refund blocks field-service continuation too',()=>{
 const h={...base,appointment:{...a,modality:'HOME_VISIT'},snapshot:{...s,modality:'HOME_VISIT'}};
 expectClear(h,'home visit eligible');
 expectBlocked({...h,invoice:{...i,status:'REFUNDED',amountRefundedMinor:10000}},
  'INVOICE_NOT_PAYABLE','home-visit refund');
});


test('pending gateway refund blocks further clinic care before refund settlement',()=>{
 expectClear(base,'initial paid state');
 expectBlocked({...base,pendingRefundCount:1},'REFUND_REQUIRES_REVIEW',
  'gateway may have succeeded while invoice still looks paid');
});
test('pending refund blocks insured care, even with valid prior authorization',()=>{
 expectClear(insured,'initial covered state');
 expectBlocked({...insured,pendingRefundCount:2},'REFUND_REQUIRES_REVIEW',
  'pending insurer-related refund review');
});
test('missing refund count is a billing evidence error, not implicit clearance',()=>{
 expectBlocked({...base,pendingRefundCount:undefined},'BILLING_INCONSISTENT',
  'never authorize with incomplete refund evidence');
});
test('negative refund count cannot pass validation',()=>{
 expectBlocked({...base,pendingRefundCount:-1},'BILLING_INCONSISTENT',
  'malformed refund evidence');
});
