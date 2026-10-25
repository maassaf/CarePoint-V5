'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {scenarioFor,safeEvidenceName,reconcileProfessionalEvidence}=require('./professional-acceptance-contract.cjs');
const evidenceDir=fs.mkdtempSync(path.join(os.tmpdir(),'carepoint-v4-uat-'));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO9BDuEAAAAASUVORK5CYII=','base64');
test.after(()=>fs.rmSync(evidenceDir,{recursive:true,force:true}));

const evidence=(caseId,decision='ACCEPTED',canStartCare=true)=>{
 const appointmentId='uat-appt-0001';
 const row={id:appointmentId,patientId:'uat-patient',providerId:'uat-provider',
  modality:scenarioFor(caseId).modality,status:'CONFIRMED',
  professionalDecisionStatus:decision,financialClearance:{cleared:true},
  canStartCare,compensationStatus:null};
 const stepId=caseId+'-02';
 const file=safeEvidenceName(caseId,stepId);
 fs.writeFileSync(path.join(evidenceDir,file),png);
 const split=caseId==='OTH-I01';
 const full=caseId==='MED-T04';
 const amount=split?17000:15500;
 const patientMinor=split?5100:full?0:15500;
 return {caseId,appointmentId,patientRow:{...row},professionalRow:{...row},evidenceDir,
  finance:{invoice:{id:'invoice-01',appointmentId,totalMinor:amount,currency:'SAR'},
   ...(!full?{paymentIntent:{id:'intent-01',status:'SUCCEEDED',amountMinor:patientMinor,currency:'SAR'},
   receipt:{id:'receipt-01',paymentIntentId:'intent-01',amountMinor:patientMinor,currency:'SAR'}}:{}),
   ...(full?{insurer:{id:'auth-01',appointmentId,status:'APPROVED',insurerMinor:15500,patientMinor:0,currency:'SAR'}}:{})},
  audit:{appointmentId,decisionEventId:'event-01'},
  screenshots:[{stepId,file,sha256:crypto.createHash('sha256').update(png).digest('hex')}],
  startGate:{canStartCare,provenance:'SERVER',httpStatus:canStartCare?200:409}};
};

test('all five acceptance UAT scenarios are mapped to the intended provider and modality',()=>{
 assert.deepEqual(['MED-T04','MED-C01','OTH-C01','OTH-H01','OTH-I01'].map(c=>[c,scenarioFor(c).providerClass,scenarioFor(c).modality]),[
  ['MED-T04','DOCTOR','TELEMEDICINE'],['MED-C01','DOCTOR','CLINIC'],
  ['OTH-C01','OTHER_PROVIDER','CLINIC'],['OTH-H01','OTHER_PROVIDER','HOME_VISIT'],
  ['OTH-I01','OTHER_PROVIDER','CLINIC']]);
 assert.equal(scenarioFor('UNREGISTERED'),null);
});

test('home and insurance evidence names are approved, exact and traversal-safe',()=>{
 for(const id of ['OTH-H01','OTH-I01']){
  assert.equal(safeEvidenceName(id,id+'-02'),id+'-02.png');
  assert.throws(()=>safeEvidenceName(id,id+'-../../secrets'),/UNSUPPORTED_CASE/);
  assert.throws(()=>safeEvidenceName(id,id+'-99'),/UNSUPPORTED_CASE/);
 }
 assert.equal(safeEvidenceName('MED-T04','MED-T04-12'),'MED-T04-12.png');
});

test('accepted and financially cleared appointment passes only with authoritative server gate and evidence',()=>{
 const input=evidence('OTH-H01');
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
 delete input.startGate;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
});

test('paid but professional pending cannot be certified startable',()=>{
 const input=evidence('MED-T04','PENDING',true);
 assert.equal(reconcileProfessionalEvidence(input,{decision:'PENDING',canStartCare:false}).status,'FAIL');
 input.patientRow.canStartCare=input.professionalRow.canStartCare=input.startGate.canStartCare=false;
 input.startGate.httpStatus=409;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'PENDING',canStartCare:false}).status,'PASS');
});

test('decline after payment demands compensation proof without claiming refund succeeded',()=>{
 const input=evidence('OTH-I01','DECLINED',false);
 input.patientRow.compensationStatus=input.professionalRow.compensationStatus='PENDING';
 input.startGate.httpStatus=409;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'PENDING'}).status,'BLOCKED');
 input.finance.compensation={id:'job-01',status:'PENDING',appointmentId:input.appointmentId,jobs:[
  {id:'card-job',sourceType:'CARD_PAYMENT',appointmentId:input.appointmentId,amountMinor:5100,currency:'SAR',status:'PENDING'},
  {id:'insurer-job',sourceType:'INSURANCE_AUTHORIZATION',appointmentId:input.appointmentId,amountMinor:11900,currency:'SAR',status:'PENDING'}
 ]};
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED',insurerMinor:11900,patientMinor:5100,currency:'SAR'};
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'PENDING'}).status,'PASS');
 input.finance.compensation.status='SUCCEEDED';
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'PENDING'}).status,'FAIL');
});

test('cross-actor booking mismatch and missing screenshots are never PASS',()=>{
 const input=evidence('MED-C01');
 input.professionalRow.providerId='other-provider';
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
 input.professionalRow.providerId=input.patientRow.providerId;
 input.screenshots=[];
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
});

test('insurance cases need insurer authorization evidence, not solely a payment receipt',()=>{
 const input=evidence('OTH-I01');
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED',insurerMinor:11900,patientMinor:5100,currency:'SAR'};
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
});

test('tampered PNG bytes and a missing screenshot cannot be certified',()=>{
 const input=evidence('OTH-H01');
 input.screenshots[0].sha256='0'.repeat(64);
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
 input.screenshots[0].sha256=crypto.createHash('sha256').update(png).digest('hex');
 input.evidenceDir=path.join(evidenceDir,'missing');
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
});

test('full insurance authorization with zero patient payment is valid without a fabricated charge',()=>{
 const input=evidence('MED-T04');
 input.finance.invoice={id:'invoice-01',appointmentId:input.appointmentId,totalMinor:15500,currency:'SAR'};
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED',
  insurerMinor:15500,patientMinor:0,currency:'SAR'};
 delete input.finance.paymentIntent;
 delete input.finance.receipt;
 input.patientRow.compensationStatus=input.professionalRow.compensationStatus=null;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
});

test('partial insurance refuses sums exceeding invoice amount and a mismatched copay',()=>{
 const input=evidence('OTH-I01');
 input.finance.invoice={id:'invoice-01',appointmentId:input.appointmentId,totalMinor:17000,currency:'SAR'};
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED',
  insurerMinor:11900,patientMinor:5100,currency:'SAR'};
 input.finance.paymentIntent={id:'intent-01',status:'SUCCEEDED',amountMinor:5100,currency:'SAR'};
 input.finance.receipt={id:'receipt-01',paymentIntentId:'intent-01',amountMinor:5100,currency:'SAR'};
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
 input.finance.insurer.insurerMinor=12000;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
 input.finance.insurer.insurerMinor=11900;
 input.finance.paymentIntent.amountMinor=5000;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
});

test('card capture requires invoice currency and exact receipt amount',()=>{
 const input=evidence('MED-C01');
 input.finance.invoice={id:'invoice-01',appointmentId:input.appointmentId,totalMinor:15500,currency:'SAR'};
 input.finance.paymentIntent={id:'intent-01',status:'SUCCEEDED',amountMinor:15500,currency:'SAR'};
 input.finance.receipt={id:'receipt-01',paymentIntentId:'intent-01',amountMinor:15500,currency:'SAR'};
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
 input.finance.receipt.currency='USD';
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
});

test('decline before charging need not invent an intent, receipt or refund job',()=>{
 const input=evidence('OTH-C01','DECLINED',false);
 input.finance.invoice={id:'invoice-01',appointmentId:input.appointmentId,totalMinor:15500,currency:'SAR'};
 delete input.finance.paymentIntent;
 delete input.finance.receipt;
 input.patientRow.financialClearance.cleared=input.professionalRow.financialClearance.cleared=false;
 input.patientRow.compensationStatus=input.professionalRow.compensationStatus=null;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false}).status,'PASS');
});

test('absence of a compensation field is not equivalent to an explicit null',()=>{
 const input=evidence('MED-C01');
 delete input.patientRow.compensationStatus;
 delete input.professionalRow.compensationStatus;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
});

test('70/30 decline requires separate insurer-release and patient-refund jobs',()=>{
 const input=evidence('OTH-I01','DECLINED',false);
 input.patientRow.compensationStatus=input.professionalRow.compensationStatus='PENDING';
 input.startGate.canStartCare=false;
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED',
  insurerMinor:11900,patientMinor:5100,currency:'SAR'};
 input.finance.compensation={id:'batch-01',appointmentId:input.appointmentId,status:'PENDING'};
 const expected={decision:'DECLINED',canStartCare:false,compensationStatus:'PENDING'};
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'BLOCKED');
 input.finance.compensation.jobs=[
  {id:'patient-job',appointmentId:input.appointmentId,sourceType:'CARD_PAYMENT',
   amountMinor:5100,currency:'SAR',status:'PENDING'},
  {id:'insurer-job',appointmentId:input.appointmentId,sourceType:'INSURANCE_AUTHORIZATION',
   amountMinor:11900,currency:'SAR',status:'PENDING'}
 ];
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'PASS');
 input.finance.compensation.jobs[1].amountMinor=11800;
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'FAIL');
});
