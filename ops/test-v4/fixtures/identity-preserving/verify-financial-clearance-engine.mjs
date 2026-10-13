import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {decideTelehealthFinancialClearance} from '../../../../services/api/src/modules/telehealth/telehealth-financial-clearance.engine.ts';
const samples=readFileSync(process.argv[2],'utf8').trim().split('\n').map(line=>JSON.parse(line));
const dates=(obj,keys)=>{if(!obj)return null;const result={...obj};for(const key of keys)if(result[key])result[key]=new Date(result[key]);return result;};
const toEvidence=r=>({
 appointment:r.appointment,snapshot:r.snapshot,invoice:r.invoice,receipts:r.receipts,
 pendingRefundCount:r.pendingRefundCount??0,
 coverage:dates(r.coverage,['effectiveFrom','effectiveUntil']),
 eligibility:dates(r.eligibility,['expiresAt']),
 authorization:dates(r.authorization,['validUntil']),
 now:new Date(),
});
const cohorts=Object.fromEntries(samples.map(s=>[s.cohort,toEvidence(s)]));
let tested=0;
const check=(name,e,cleared,reason)=>{
 const actual=decideTelehealthFinancialClearance(e);
 assert.deepEqual(actual,{cleared,reason},name); tested++;
 console.log('PASS',name,reason);
};
check('paid_receipt_verified',cohorts.card_paid,true,'CLEARED');
check('insured_eligibility_and_authorization',cohorts.insured,true,'CLEARED');
check('unpaid_denied',cohorts.unpaid,false,'PATIENT_PAYMENT_PENDING');
check('paid_without_receipt_denied',{...cohorts.card_paid,receipts:[]},false,'PATIENT_PAYMENT_UNVERIFIED');
check('inactive_coverage_denied',{...cohorts.insured,coverage:{...cohorts.insured.coverage,status:'INACTIVE'}},false,'COVERAGE_NOT_ACTIVE');
check('insurer_eligibility_denied',{...cohorts.insured,eligibility:{...cohorts.insured.eligibility,status:'NOT_ELIGIBLE'}},false,'ELIGIBILITY_NOT_CONFIRMED');
check('missing_prior_auth_denied',{...cohorts.insured,authorization:null},false,'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
check('appointment_not_confirmed_denied',{...cohorts.card_paid,appointment:{...cohorts.card_paid.appointment,status:'REQUESTED'}},false,'APPOINTMENT_NOT_CONFIRMED');
check('missing_billing_denied',{...cohorts.unpaid,invoice:null},false,'BILLING_RECORD_MISSING');
console.log('RESULT',tested+'/'+tested,'isolated actual-row engine scenarios');
