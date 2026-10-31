'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const zlib=require('node:zlib');
const {scenarioFor,safeEvidenceName,capturePayload,
 reconcileProfessionalEvidence:baseReconcile}=require('./professional-acceptance-contract.cjs');
const visualTrust={captureHmacKey:Buffer.alloc(32,7),expectedRunId:'synthetic-test-run',
 patientActorAccountId:'synthetic-patient-account',
 professionalActorAccountId:'synthetic-professional-account'};
const reconcileProfessionalEvidence=(input,expected)=>baseReconcile(input,expected,visualTrust);
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
const crc32=bytes=>{let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0};
const chunk=(type,data)=>{const name=Buffer.from(type,'ascii'),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([name,data])));return Buffer.concat([size,name,data,crc]);};
const makePng=(width,height)=>{
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);ihdr[8]=8;ihdr[9]=6;
 const pixels=Buffer.alloc((width*4+1)*height);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
};
const signature=receipt=>crypto.createHmac('sha256',visualTrust.captureHmacKey).update(capturePayload(receipt)).digest('hex');
const evidenceDir=fs.mkdtempSync(path.join(os.tmpdir(),'carepoint-v4-uat-'));
const png=makePng(640,360);
test.after(()=>fs.rmSync(evidenceDir,{recursive:true,force:true}));

const evidence=(caseId,decision='ACCEPTED',canStartCare=true)=>{
 const appointmentId='uat-appt-0001';
 const row={id:appointmentId,patientId:'uat-patient',providerId:'uat-provider',
  modality:scenarioFor(caseId).modality,status:'CONFIRMED',
  professionalDecisionStatus:decision,financialClearance:{cleared:true},
  canStartCare,compensationStatus:null};
 const steps=scenarioFor(caseId).visualSteps.map(s=>caseId+'-'+s);
 const screenshots=steps.map(stepId=>{
  const file=safeEvidenceName(caseId,stepId);
  fs.writeFileSync(path.join(evidenceDir,file),png);
  return {stepId,file,sha256:crypto.createHash('sha256').update(png).digest('hex')};
 });
 const captureReceipts=screenshots.map(entry=>{
  const proof={runId:visualTrust.expectedRunId,caseId,appointmentId,
   stepId:entry.stepId,sha256:entry.sha256,actorRole:'PATIENT',
   actorAccountId:visualTrust.patientActorAccountId,
   capturedAt:'2026-10-31T03:00:00.000Z',captureMode:'BROWSER_AUTHENTICATED'};
  return {...proof,signature:signature(proof)};
 });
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
  screenshots,captureReceipts,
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

test('MED-T04 requires both distinct, signed visual steps',()=>{
 const input=evidence('MED-T04');
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'PASS');
 input.screenshots.pop(); input.captureReceipts.pop();
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'BLOCKED');
});
test('tiny but valid PNG cannot certify clinical evidence',()=>{
 const input=evidence('OTH-H01'),tiny=makePng(1,1);
 fs.writeFileSync(path.join(evidenceDir,input.screenshots[0].file),tiny);
 input.screenshots[0].sha256=crypto.createHash('sha256').update(tiny).digest('hex');
 input.captureReceipts[0].sha256=input.screenshots[0].sha256;
 input.captureReceipts[0].signature=signature(input.captureReceipts[0]);
 assert.equal(reconcileProfessionalEvidence(input,{decision:'ACCEPTED',canStartCare:true}).status,'FAIL');
});
test('tampered receipt signature, run ownership or actor identity never passes',()=>{
 const input=evidence('OTH-C01'),expected={decision:'ACCEPTED',canStartCare:true};
 input.captureReceipts[0].signature='0'.repeat(64);
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'FAIL');
 input.captureReceipts[0].signature=signature(input.captureReceipts[0]);
 input.captureReceipts[0].runId='different-run';
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'FAIL');
 input.captureReceipts[0].runId=visualTrust.expectedRunId;
 input.captureReceipts[0].actorAccountId='wrong-actor';
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'FAIL');
});
test('unsigned synthetic screenshot cannot pass with no trusted capture signer',()=>{
 const input=evidence('OTH-H01'),expected={decision:'ACCEPTED',canStartCare:true};
 assert.equal(baseReconcile(input,expected).status,'BLOCKED');
 delete input.captureReceipts;
 assert.equal(baseReconcile(input,expected,visualTrust).status,'BLOCKED');
});
test('duplicate step metadata never counts as two capture proofs',()=>{
 const input=evidence('MED-T04'),expected={decision:'ACCEPTED',canStartCare:true};
 input.screenshots[1]=input.screenshots[0];
 assert.equal(reconcileProfessionalEvidence(input,expected).status,'BLOCKED');
});
