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
  canStartCare,compensationStatus:'NOT_REQUIRED'};
 const stepId=caseId+'-02';
 const file=safeEvidenceName(caseId,stepId);
 fs.writeFileSync(path.join(evidenceDir,file),png);
 return {caseId,appointmentId,patientRow:{...row},professionalRow:{...row},evidenceDir,
  finance:{invoice:{id:'invoice-01',appointmentId},paymentIntent:{id:'intent-01',status:'SUCCEEDED'},
   receipt:{id:'receipt-01',paymentIntentId:'intent-01'},
   ...(caseId==='MED-T04'?{insurer:{id:'auth-01',appointmentId,status:'APPROVED'}}:{})},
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
 input.patientRow.compensationStatus=input.professionalRow.compensationStatus='REFUND_PENDING';
 input.startGate.httpStatus=409;
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'REFUND_PENDING'}).status,'BLOCKED');
 input.finance.compensation={id:'job-01',status:'REFUND_PENDING',appointmentId:input.appointmentId};
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED'};
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'REFUND_PENDING'}).status,'PASS');
 input.finance.compensation.status='SUCCEEDED';
 assert.equal(reconcileProfessionalEvidence(input,{decision:'DECLINED',canStartCare:false,compensationStatus:'REFUND_PENDING'}).status,'FAIL');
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
 input.finance.insurer={id:'auth-01',appointmentId:input.appointmentId,status:'APPROVED'};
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
