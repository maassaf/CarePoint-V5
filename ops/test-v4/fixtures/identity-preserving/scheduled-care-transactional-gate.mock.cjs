const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const Module=require('node:module');
Module._extensions['.ts']=(mod,filename)=>{
 const fs=require('node:fs');
 const js=ts.transpileModule(fs.readFileSync(filename,'utf8'),{
   compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
     esModuleInterop:true},
   fileName:filename,reportDiagnostics:true
 });
 const errors=(js.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error);
 assert.equal(errors.length,0,'TypeScript transpilation must be valid');
 mod._compile(js.outputText,filename);
};
const {assertScheduledCareFinancialClearance:authorize,scheduledCareFinancialGateEnabled:enabled}
 =require('/app/services/api/src/modules/telehealth/scheduled-care-financial-gate.ts');

const a={id:'appt',patientId:'patient',providerId:'doctor',
 serviceId:'service',modality:'CLINIC',status:'CONFIRMED'};
const snapshot={appointmentId:'appt',patientId:'patient',providerId:'doctor',
 serviceId:'service',modality:'CLINIC',currency:'USD',totalMinor:1000};
const invoice={id:'invoice',appointmentId:'appt',patientId:'patient',providerId:'doctor',
 currency:'USD',totalMinor:1000,patientResponsibilityMinor:1000,
 insurerResponsibilityMinor:0,amountPaidMinor:1000,amountRefundedMinor:0,
 balanceDueMinor:0,status:'PAID'};
const receipts=[{invoiceId:'invoice',patientId:'patient',providerId:'doctor',
 currency:'USD',amountMinor:1000}];
const coverage={id:'coverage',patientId:'patient',status:'ACTIVE',
 effectiveFrom:new Date('2026-01-01T00:00:00Z'),effectiveUntil:new Date('2028-01-01T00:00:00Z')};
const eligibility={appointmentId:'appt',coverageId:'coverage',patientId:'patient',
 status:'ELIGIBLE',estimatedPatientMinor:0,estimatedInsurerMinor:1000,
 expiresAt:new Date('2027-01-01T00:00:00Z')};
const priorAuthorization={appointmentId:'appt',coverageId:'coverage',
 patientId:'patient',status:'APPROVED',approvedAmountMinor:1000,
 validUntil:new Date('2027-01-01T00:00:00Z')};

function db(options={}){
 let reads=0;
 const row=(key,value)=>(...args)=>{reads++;return options[key]===undefined?value:options[key]};
 const tx={
  invoice:{findUnique:row('invoice',invoice)},
  pricingSnapshot:{findUnique:row('snapshot',snapshot)},
  paymentReceipt:{findMany:row('receipts',receipts)},
  paymentRefund:{count:row('pendingRefundCount',0)},
  insuranceEligibilityCheck:{findFirst:row('eligibility',null)},
  insuranceCoverage:{findUnique:row('coverage',null)},
  priorAuthorization:{findFirst:row('authorization',null)},
 };
 return {tx,get reads(){return reads}};
}
async function caseRun(name,who,values,expectedReason){
 await test(name,async()=>{
  process.env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED='true';
  const input=db(values);
  if(expectedReason){
   await assert.rejects(()=>authorize(input.tx,who),error=>{
    assert.equal(error.getStatus?.(),409);
    assert.ok(error.message.includes(expectedReason));
    return true;
   });
  }else await authorize(input.tx,who);
  if(['CLINIC','HOME_VISIT'].includes(who.modality))assert.ok(input.reads>0);
 });
}
(async()=>{
 await caseRun('paid clinic',a,{},null);
 await caseRun('paid home',{...a,modality:'HOME_VISIT'},{snapshot:{...snapshot,modality:'HOME_VISIT'}},null);
 await caseRun('unpaid clinic',a,{invoice:{...invoice,amountPaidMinor:0,balanceDueMinor:1000},
   receipts:[]},'PATIENT_PAYMENT_PENDING');
 await caseRun('receipt missing',a,{receipts:[]},'PATIENT_PAYMENT_UNVERIFIED');
 await caseRun('a pending refund blocks clinic start',a,{pendingRefundCount:1},'REFUND_REQUIRES_REVIEW');
 await caseRun('pending refund blocks home arrival',{...a,modality:'HOME_VISIT'},
   {snapshot:{...snapshot,modality:'HOME_VISIT'},pendingRefundCount:1},'REFUND_REQUIRES_REVIEW');
 await caseRun('missing invoice',a,{invoice:null},'BILLING_RECORD_MISSING');
 await caseRun('unconfirmed clinic',{...a,status:'REQUESTED'},{},'APPOINTMENT_NOT_CONFIRMED');
 await caseRun('transport not accepted',{...a,modality:'MEDICAL_TRANSPORT'},{},'cannot authorize this modality');
 await caseRun('emergency not blocked via scheduled gate',{...a,modality:'EMERGENCY_AMBULANCE'},{},'cannot authorize this modality');
 await caseRun('approved insurance',a,{
   invoice:{...invoice,patientResponsibilityMinor:0,insurerResponsibilityMinor:1000,
    amountPaidMinor:0,balanceDueMinor:0},
   receipts:[],eligibility,coverage,authorization:priorAuthorization
 },null);
 await caseRun('unverified insurer authorization',a,{
   invoice:{...invoice,patientResponsibilityMinor:0,insurerResponsibilityMinor:1000,
    amountPaidMinor:0,balanceDueMinor:0},
   receipts:[],eligibility,coverage,authorization:null
 },'PRIOR_AUTHORIZATION_NOT_CONFIRMED');
 await test('opt-in defaults to off and reads no payment records',async()=>{
   delete process.env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED;
   assert.equal(enabled(),false);
   const input=db({invoice:null});
   await authorize(input.tx,a);
   assert.equal(input.reads,0);
 });
 await test('opt-in must be exactly true ignoring casing/whitespace',async()=>{
   process.env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED=' TRUE ';
   assert.equal(enabled(),true);
   const input=db({invoice:null});
   await assert.rejects(()=>authorize(input.tx,a),error=>error.getStatus()===409);
   delete process.env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED;
 });
})().catch(e=>{console.error('TRANSACTIONAL_GATE_TEST_FAIL',e.message);process.exitCode=1});
