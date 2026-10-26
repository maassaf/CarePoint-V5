import test from 'node:test';
import assert from 'node:assert/strict';
import {decideTelehealthFinancialClearance as decide} from '../src/modules/telehealth/telehealth-financial-clearance.engine.ts';
const time = new Date('2026-10-12T12:00:00Z');
function paid() {
  return {
    appointment:{id:'a',patientId:'p',providerId:'d',serviceId:'s',status:'CONFIRMED',modality:'TELEMEDICINE'},
    snapshot:{appointmentId:'a',patientId:'p',providerId:'d',serviceId:'s',modality:'TELEMEDICINE',totalMinor:12000,currency:'USD'},
    invoice:{id:'i',appointmentId:'a',patientId:'p',providerId:'d',currency:'USD',totalMinor:12000,patientResponsibilityMinor:12000,insurerResponsibilityMinor:0,amountPaidMinor:12000,amountRefundedMinor:0,balanceDueMinor:0,status:'PAID'},
    receipts:[{invoiceId:'i',patientId:'p',providerId:'d',amountMinor:12000,currency:'USD'}],
    pendingRefundCount:0,coverage:null,eligibility:null,authorization:null,now:time
  };
}
function insured(){
  const e=paid();
  e.invoice.patientResponsibilityMinor=2000;e.invoice.insurerResponsibilityMinor=10000;e.invoice.amountPaidMinor=2000;e.receipts[0].amountMinor=2000;
  e.coverage={id:'c',patientId:'p',status:'ACTIVE',effectiveFrom:new Date('2026-01-01Z'),effectiveUntil:new Date('2026-10-12Z')};
  e.eligibility={appointmentId:'a',coverageId:'c',patientId:'p',status:'ELIGIBLE',estimatedPatientMinor:2000,estimatedInsurerMinor:10000,expiresAt:new Date('2026-10-13Z')};
  e.authorization={appointmentId:'a',coverageId:'c',patientId:'p',status:'APPROVED',approvedAmountMinor:10000,validUntil:new Date('2026-10-13Z')};
  return e;
}
function reject(e,reason){assert.deepEqual(decide(e),{cleared:false,reason});}
test('verified paid appointment clears',()=>assert.equal(decide(paid()).cleared,true));
test('no invoice or pricing snapshot fails closed',()=>{
  const a=paid();a.invoice=null;reject(a,'BILLING_RECORD_MISSING');
  const b=paid();b.snapshot=null;reject(b,'BILLING_RECORD_MISSING');
});
test('unconfirmed appointment cannot clear',()=>{
  const a=paid();a.appointment.status='REQUESTED';reject(a,'APPOINTMENT_NOT_CONFIRMED');
});
test('patient, provider, service, price and currency are bound to appointment',()=>{
  for(const mutate of [
    e=>e.invoice.patientId='other',e=>e.invoice.providerId='other',e=>e.snapshot.serviceId='other',
    e=>e.invoice.totalMinor=200,e=>e.invoice.currency='EUR',e=>e.invoice.balanceDueMinor=12
  ]){const e=paid();mutate(e);reject(e,'BILLING_INCONSISTENT');}
});
test('refunds, voided invoices, incomplete co-pay and forged paid status deny',()=>{
  const a=paid();a.invoice.amountRefundedMinor=5;reject(a,'REFUND_REQUIRES_REVIEW');
  const b=paid();b.invoice.status='VOID';reject(b,'INVOICE_NOT_PAYABLE');
  const c=paid();c.invoice.balanceDueMinor=100;c.invoice.amountPaidMinor=11900;reject(c,'PATIENT_PAYMENT_PENDING');
  const d=paid();d.invoice.status='OPEN';reject(d,'BILLING_INCONSISTENT');
});
test('paid flag with no receipts, wrong recipient or currency cannot clear',()=>{
  const a=paid();a.receipts=[];reject(a,'PATIENT_PAYMENT_UNVERIFIED');
  const b=paid();b.receipts[0].patientId='other';reject(b,'PATIENT_PAYMENT_UNVERIFIED');
  const c=paid();c.receipts[0].currency='EUR';reject(c,'PATIENT_PAYMENT_UNVERIFIED');
});
test('true zero-cost service may clear with zero-priced snapshot',()=>{
  const e=paid();e.snapshot.totalMinor=0;e.invoice.totalMinor=0;e.invoice.patientResponsibilityMinor=0;e.invoice.amountPaidMinor=0;e.receipts=[];
  assert.equal(decide(e).cleared,true);
  e.snapshot.totalMinor=100;reject(e,'BILLING_INCONSISTENT');
});
test('eligible active insurance, settled copay, and approved authorization clear',()=>assert.equal(decide(insured()).cleared,true));
test('eligible insurance cannot substitute for prior approval',()=>{
  const a=insured();a.authorization=null;reject(a,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
  const b=insured();b.authorization.status='DENIED';reject(b,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
  const c=insured();c.authorization.approvedAmountMinor=9000;reject(c,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
});
test('explicit authorization NOT_REQUIRED with current eligibility may clear',()=>{
  const e=insured();e.authorization.status='NOT_REQUIRED';e.authorization.approvedAmountMinor=null;
  assert.equal(decide(e).cleared,true);
});
test('expired authorization, eligibility, and coverage deny',()=>{
  const a=insured();a.authorization.validUntil=time;reject(a,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
  const b=insured();b.eligibility.expiresAt=time;reject(b,'ELIGIBILITY_NOT_CONFIRMED');
  const c=insured();c.coverage.effectiveUntil=new Date('2026-10-11Z');reject(c,'COVERAGE_NOT_ACTIVE');
});
test('inactive coverage and mismatched patient responsibility deny',()=>{
  const a=insured();a.coverage.status='EXPIRED';reject(a,'COVERAGE_NOT_ACTIVE');
  const b=insured();b.eligibility.estimatedPatientMinor=0;reject(b,'ELIGIBILITY_NOT_CONFIRMED');
});
test('zero patient copay still requires insurer authorization',()=>{
  const e=insured();e.invoice.patientResponsibilityMinor=0;e.invoice.insurerResponsibilityMinor=12000;
  e.invoice.amountPaidMinor=0;e.receipts=[];e.eligibility.estimatedPatientMinor=0;e.eligibility.estimatedInsurerMinor=12000;e.authorization.approvedAmountMinor=12000;
  assert.equal(decide(e).cleared,true);e.authorization.status='PENDING';reject(e,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
});
test('undocumented emergency flag is never a payment bypass',()=>{
  const e=paid();e.invoice=null;e.appointment.emergency=true;reject(e,'BILLING_RECORD_MISSING');
});
