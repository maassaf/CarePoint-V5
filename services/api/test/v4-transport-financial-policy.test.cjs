'use strict';
const assert=require('node:assert/strict');
const {assessScheduledTransportFinancialClearance: assess}=require('../dist/modules/transport/transport-financial-clearance.policy.js');
const NOW=new Date('2026-10-18T12:00:00Z');
const LATER=new Date('2026-10-19T12:00:00Z');
const YESTERDAY=new Date('2026-10-17T12:00:00Z');
function base(mode='GROUND'){
 return {
  request:{id:'transport-request-001',patientId:'patient-001',mode,status:'REQUESTED'},
  quote:{transportRequestId:'transport-request-001',patientId:'patient-001',mode,totalMinor:15500,currency:'SAR',validUntil:LATER,patientResponsibilityMinor:15500,insurerResponsibilityMinor:0,quoteVersion:1},
  receipts:[{receiptId:'receipt-001',intentId:'intent-001',transportRequestId:'transport-request-001',patientId:'patient-001',currency:'SAR',status:'SUCCEEDED',amountMinor:15500,refundedMinor:0}],
  insurance:null,
 };
}
let pass=0;
function check(name,mutate,expectedCleared,reason){
 const input=base();
 mutate(input);
 const result=assess(input,NOW);
 assert.equal(result.cleared,expectedCleared,name+': clearance');
 assert.equal(result.reason,reason,name+': expected reason');
 pass++;
}
check('card',()=>{},true,'VERIFIED_FINANCIAL_CLEARANCE');
check('air_card',e=>{e.request.mode='AIR';e.quote.mode='AIR';},true,'VERIFIED_FINANCIAL_CLEARANCE');
check('missing_quote',e=>e.quote=null,false,'MISSING_VERIFIED_TRANSPORT_QUOTE');
check('wrong_request',e=>e.quote.transportRequestId='other',false,'QUOTE_IDENTITY_MISMATCH');
check('wrong_patient',e=>e.request.patientId='other',false,'QUOTE_IDENTITY_MISMATCH');
check('wrong_mode',e=>e.quote.mode='AIR',false,'QUOTE_IDENTITY_MISMATCH');
check('expired_quote',e=>e.quote.validUntil=YESTERDAY,false,'INVALID_OR_EXPIRED_QUOTE');
check('zero_price_without_waiver',e=>{e.quote.totalMinor=0;e.quote.patientResponsibilityMinor=0;e.receipts=[]},false,'QUOTE_ALLOCATION_MISMATCH');
check('allocation_inconsistent',e=>e.quote.patientResponsibilityMinor=100,false,'QUOTE_ALLOCATION_MISMATCH');
check('missing_receipt',e=>e.receipts=[],false,'PATIENT_BALANCE_NOT_FULLY_SETTLED');
check('partial_card',e=>e.receipts[0].amountMinor=100,false,'PATIENT_BALANCE_NOT_FULLY_SETTLED');
check('overpayment',e=>e.receipts[0].amountMinor=15501,false,'PATIENT_BALANCE_NOT_FULLY_SETTLED');
check('failed_intent',e=>e.receipts[0].status='FAILED',false,'INVALID_PAYMENT_RECEIPT');
check('processing_intent',e=>e.receipts[0].status='PROCESSING',false,'INVALID_PAYMENT_RECEIPT');
check('wrong_currency',e=>e.receipts[0].currency='USD',false,'INVALID_PAYMENT_RECEIPT');
check('wrong_receipt_patient',e=>e.receipts[0].patientId='other',false,'INVALID_PAYMENT_RECEIPT');
check('duplicate_receipt',e=>e.receipts.push({...e.receipts[0]}),false,'INVALID_PAYMENT_RECEIPT');
check('duplicate_intent',e=>e.receipts.push({...e.receipts[0],receiptId:'receipt-002'}),false,'INVALID_PAYMENT_RECEIPT');
check('refund',e=>e.receipts[0].refundedMinor=500,false,'PATIENT_BALANCE_NOT_FULLY_SETTLED');
check('fully_insured',e=>{e.quote.insurerResponsibilityMinor=15500;e.quote.patientResponsibilityMinor=0;e.receipts=[];e.insurance={transportRequestId:e.request.id,patientId:e.request.patientId,approvedAmountMinor:15500,status:'APPROVED',authorizationId:'auth001',validUntil:LATER}},true,'VERIFIED_FINANCIAL_CLEARANCE');
check('partially_insured_copay',e=>{e.quote.insurerResponsibilityMinor=12500;e.quote.patientResponsibilityMinor=3000;e.receipts[0].amountMinor=3000;e.insurance={transportRequestId:e.request.id,patientId:e.request.patientId,approvedAmountMinor:12500,status:'APPROVED',authorizationId:'auth001',validUntil:LATER}},true,'VERIFIED_FINANCIAL_CLEARANCE');
check('denied_insurance',e=>{e.quote.insurerResponsibilityMinor=12500;e.quote.patientResponsibilityMinor=3000;e.receipts[0].amountMinor=3000;e.insurance={transportRequestId:e.request.id,patientId:e.request.patientId,approvedAmountMinor:12500,status:'DENIED',authorizationId:'auth001',validUntil:LATER}},false,'UNVERIFIED_OR_EXPIRED_INSURANCE');
check('expired_insurance',e=>{e.quote.insurerResponsibilityMinor=15500;e.quote.patientResponsibilityMinor=0;e.receipts=[];e.insurance={transportRequestId:e.request.id,patientId:e.request.patientId,approvedAmountMinor:15500,status:'APPROVED',authorizationId:'auth001',validUntil:YESTERDAY}},false,'UNVERIFIED_OR_EXPIRED_INSURANCE');
check('insurance_no_copay_receipt',e=>{e.quote.insurerResponsibilityMinor=12500;e.quote.patientResponsibilityMinor=3000;e.receipts=[];e.insurance={transportRequestId:e.request.id,patientId:e.request.patientId,approvedAmountMinor:12500,status:'APPROVED',authorizationId:'auth001',validUntil:LATER}},false,'PATIENT_BALANCE_NOT_FULLY_SETTLED');
check('cancelled_request',e=>e.request.status='CANCELLED',false,'TRANSPORT_STATUS_NOT_ELIGIBLE');
check('completed_request',e=>e.request.status='COMPLETED',false,'TRANSPORT_STATUS_NOT_ELIGIBLE');
check('approved_provider_assigned',e=>e.request.status='ASSIGNED',true,'VERIFIED_FINANCIAL_CLEARANCE');
console.log(JSON.stringify({transportFinancialPolicyScenarios:pass,result:'PASS',scope:'pure policy only; no API/DB/dispatch integration',currency:'SAR',modes:['GROUND','AIR']}));
