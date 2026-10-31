'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

// Pure, read-only evidence contract. No appointment, payment, compensation or
// clinical-start write is ever performed by this module.
const CASES=Object.freeze({
 'MED-T04':{providerClass:'DOCTOR',modality:'TELEMEDICINE',insurance:true,visualSteps:['02','12']},
 'MED-C01':{providerClass:'DOCTOR',modality:'CLINIC',insurance:false,visualSteps:['02']},
 'OTH-C01':{providerClass:'OTHER_PROVIDER',modality:'CLINIC',insurance:false,visualSteps:['02']},
 'OTH-H01':{providerClass:'OTHER_PROVIDER',modality:'HOME_VISIT',insurance:false,visualSteps:['02']},
 'OTH-I01':{providerClass:'OTHER_PROVIDER',modality:'CLINIC',insurance:true,visualSteps:['02']}
});
const LEGACY_VISUAL=Object.freeze({
 'MED-T01':['02','09'],'MED-T02':['02','09'],'MED-T03':['02','09'],
 'MED-T05':['02','12'],'MED-T06':['02','12']
});
const allowedStates=new Set(['ACCEPTED','DECLINED','PENDING']);
const result=(status,detail)=>({status,detail});
const missing=detail=>result('BLOCKED',detail);
const conflict=detail=>result('FAIL',detail);
const scenarioFor=id=>CASES[id]||null;
const money=n=>Number.isSafeInteger(n)&&n>=0;

// Each browser-capture receipt must be signed by a trusted, internal agent
// AFTER verifying the role-scoped session. The signing key comes from the
// server's trusted runtime, never from the inspected evidence or user input.
// No signer means NO clinical PASS, even for byte-perfect images.
const captureFields=Object.freeze([
 'runId','caseId','appointmentId','stepId','sha256','actorRole',
 'actorAccountId','capturedAt','captureMode'
]);
function capturePayload(receipt){
 return JSON.stringify(captureFields.map(field=>receipt?.[field]??null));
}
function verifyVisualBundle(input,spec,options={}){
 const screenshots=input?.screenshots;
 if(!Array.isArray(screenshots)||screenshots.length===0)
  return missing('AUTHENTICATED_SCREENSHOT_WITH_HASH_REQUIRED');
 const expectedSteps=spec.visualSteps.map(step=>input.caseId+'-'+step);
 const steps=screenshots.map(x=>x?.stepId);
 if(steps.length!==expectedSteps.length||new Set(steps).size!==steps.length||
    !expectedSteps.every(step=>steps.includes(step)))
  return missing('COMPLETE_UNIQUE_VISUAL_STEPS_REQUIRED');
 const key=options.captureHmacKey;
 if(!Buffer.isBuffer(key)||key.length<32||!options.expectedRunId||
    !options.patientActorAccountId||!options.professionalActorAccountId)
  return missing('TRUSTED_CAPTURE_ATTESTATION_NOT_CONFIGURED');
 if(!Array.isArray(input.captureReceipts)||input.captureReceipts.length!==screenshots.length)
  return missing('SIGNED_AUTHENTICATED_CAPTURE_RECEIPTS_REQUIRED');
 const seen=new Set();
 for(const entry of screenshots){
  const checked=verifyScreenshotFile(input.evidenceDir,entry,input.caseId);
  if(checked.status!=='PASS')return checked;
  const proof=input.captureReceipts.find(x=>x?.stepId===entry.stepId);
  if(!proof||seen.has(entry.stepId))return missing('CAPTURE_RECEIPT_MISSING_OR_DUPLICATED');
  seen.add(entry.stepId);
  if(proof.runId!==options.expectedRunId||proof.caseId!==input.caseId||
     proof.appointmentId!==input.appointmentId||proof.sha256!==entry.sha256||
     proof.captureMode!=='BROWSER_AUTHENTICATED'||
     typeof proof.capturedAt!=='string'||!Number.isFinite(Date.parse(proof.capturedAt)))
    return conflict('CAPTURE_PROVENANCE_CONTEXT_MISMATCH');
  const expectedActor=proof.actorRole==='PATIENT'?options.patientActorAccountId:
    proof.actorRole==='PROFESSIONAL'?options.professionalActorAccountId:null;
  if(!expectedActor||proof.actorAccountId!==expectedActor)
    return conflict('CAPTURE_PROVENANCE_ACTOR_MISMATCH');
  if(typeof proof.signature!=='string'||!/^[a-f0-9]{64}$/.test(proof.signature))
    return missing('CAPTURE_SIGNATURE_REQUIRED');
  const signed=crypto.createHmac('sha256',key).update(capturePayload(proof)).digest();
  const supplied=Buffer.from(proof.signature,'hex');
  if(!crypto.timingSafeEqual(signed,supplied))
    return conflict('CAPTURE_SIGNATURE_INVALID');
 }
 return result('PASS','COMPLETE_SIGNED_AUTHENTICATED_VISUAL_EVIDENCE');
}


function reconcileFinance(finance,spec,appointmentId,expected,clearance){
 const invoice=finance.invoice;
 if(!invoice?.id||invoice.appointmentId!==appointmentId)return missing('INVOICE_CORRELATION_REQUIRED');
 if(!money(invoice.totalMinor)||invoice.totalMinor===0||!/^[A-Z]{3}$/.test(invoice.currency||''))
  return missing('INVOICE_TOTAL_AND_CURRENCY_REQUIRED');
 let patientDue=invoice.totalMinor;
 if(spec.insurance){
  const insurer=finance.insurer;
  if(!insurer?.id||insurer.appointmentId!==appointmentId)
   return missing('INSURER_AUTHORIZATION_CORRELATION_REQUIRED');
  if(!money(insurer.insurerMinor)||!money(insurer.patientMinor)||!insurer.currency)
   return missing('INSURER_SPLIT_AND_CURRENCY_REQUIRED');
  if(insurer.currency!==invoice.currency||insurer.insurerMinor+insurer.patientMinor!==invoice.totalMinor)
   return conflict('INSURANCE_SPLIT_AMOUNT_OR_CURRENCY_MISMATCH');
  if(clearance&&insurer.status!=='APPROVED')return conflict('INSURER_NOT_APPROVED_BUT_CLEARED');
  patientDue=insurer.patientMinor;
 }
 const intent=finance.paymentIntent,receipt=finance.receipt;
 if(!intent){
  if(receipt)return conflict('RECEIPT_WITHOUT_PAYMENT_INTENT');
  if(patientDue>0&&!(expected.decision==='DECLINED'&&clearance===false))
   return missing('PATIENT_PAYMENT_INTENT_REQUIRED');
  return result('PASS','NO_PATIENT_PAYMENT_REQUIRED');
 }
 if(!intent.id||!intent.status||!money(intent.amountMinor)||!intent.currency)
  return missing('PATIENT_INTENT_AMOUNT_AND_CURRENCY_REQUIRED');
 if(intent.currency!==invoice.currency||intent.amountMinor!==patientDue)
  return conflict('PATIENT_CHARGE_AMOUNT_OR_CURRENCY_MISMATCH');
 if(intent.status==='SUCCEEDED'){
  if(patientDue===0)return conflict('ZERO_COPAY_CANNOT_HAVE_SUCCEEDED_CHARGE');
  if(!receipt?.id||receipt.paymentIntentId!==intent.id)return missing('PAID_INTENT_RECEIPT_CORRELATION_REQUIRED');
  if(!money(receipt.amountMinor)||receipt.amountMinor!==patientDue||receipt.currency!==invoice.currency)
   return conflict('RECEIPT_AMOUNT_OR_CURRENCY_MISMATCH');
 }else{
  if(receipt)return conflict('RECEIPT_FOR_UNPAID_INTENT');
  if(clearance)return conflict('UNCLEARED_PATIENT_PAYMENT_REPORTED_CLEARED');
 }
 return result('PASS','FINANCE_AMOUNTS_RECONCILED');
}

function verifyScreenshotFile(directory,entry,caseId){
 let filename;
 try{filename=safeEvidenceName(caseId,entry?.stepId)}catch{return missing('UNSUPPORTED_VISUAL_EVIDENCE');}
 if(entry.file!==filename||typeof directory!=='string'||!path.isAbsolute(directory))
  return missing('EXACT_SCREENSHOT_PATH_REQUIRED');
 const target=path.join(directory,filename);
 try{
  const stat=fs.lstatSync(target);
  if(!stat.isFile()||stat.isSymbolicLink())return conflict('SCREENSHOT_NOT_REGULAR_FILE');
  const bytes=fs.readFileSync(target);
  if(bytes.length<64||bytes.length>20*1024*1024||
    !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||
    bytes.toString('ascii',12,16)!=='IHDR'||bytes.readUInt32BE(8)!==13)
   return conflict('SCREENSHOT_NOT_PNG');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(width<320||height<200||width>10000||height>10000)
   return conflict('SCREENSHOT_DIMENSIONS_NOT_REALISTIC');
  const actual=crypto.createHash('sha256').update(bytes).digest('hex');
  if(typeof entry.sha256!=='string'||actual!==entry.sha256.toLowerCase())
   return conflict('SCREENSHOT_SHA256_MISMATCH');
  return result('PASS','EXACT_PNG_SHA256_VERIFIED');
 }catch(e){
  if(e.code==='ENOENT')return missing('SCREENSHOT_FILE_MISSING');
  return missing('SCREENSHOT_IO_UNAVAILABLE');
 }
}

function safeEvidenceName(caseId,stepId){
 const allowed=CASES[caseId]?.visualSteps||LEGACY_VISUAL[caseId];
 if(!allowed||typeof stepId!=='string'||!allowed.some(step=>stepId===caseId+'-'+step))
  throw Error('UNSUPPORTED_CASE');
 return stepId+'.png';
}

// Validates *already captured* evidence. Does not try to infer permissions
// from a payment, clinic status, or a client-side visual label.
function reconcileProfessionalEvidence(input,expected,options={}){
 const spec=scenarioFor(input?.caseId);
 if(!spec)return missing('UAT_CASE_UNSUPPORTED');
 if(!expected||!allowedStates.has(expected.decision)||typeof expected.canStartCare!=='boolean')
  return missing('EXPECTED_DECISION_AND_GATE_REQUIRED');
 const appointmentId=input.appointmentId;
 if(typeof appointmentId!=='string'||!appointmentId)return missing('APPOINTMENT_ID_REQUIRED');
 const patient=input.patientRow,professional=input.professionalRow;
 if(!patient||!professional)return missing('BOTH_AUTHENTICATED_AGENDAS_REQUIRED');
 for(const field of ['id','patientId','providerId','status','modality']){
  if(!patient[field]||!professional[field])return missing('MISSING_BOOKING_FIELD_'+field);
  if(patient[field]!==professional[field])return conflict('CROSS_ACTOR_MISMATCH_'+field);
 }
 if(patient.id!==appointmentId)return conflict('APPOINTMENT_ID_MISMATCH');
 if(patient.modality!==spec.modality)return conflict('UNEXPECTED_MODALITY');
 const decision=patient.professionalDecisionStatus;
 if(decision==null||professional.professionalDecisionStatus==null)
  return missing('NO_PERSISTED_PROFESSIONAL_DECISION');
 if(decision!==professional.professionalDecisionStatus)return conflict('DECISION_ACTOR_MISMATCH');
 if(decision!==expected.decision)return conflict('DECISION_EXPECTATION_MISMATCH');
 const clearance=patient.financialClearance?.cleared;
 if(typeof clearance!=='boolean'||typeof professional.financialClearance?.cleared!=='boolean')
  return missing('AUTHORITATIVE_FINANCIAL_CLEARANCE_REQUIRED');
 if(clearance!==professional.financialClearance.cleared)return conflict('FINANCE_ACTOR_MISMATCH');
 if(typeof patient.canStartCare!=='boolean'||typeof professional.canStartCare!=='boolean')
  return missing('AUTHORITATIVE_CAN_START_CARE_REQUIRED');
 if(patient.canStartCare!==professional.canStartCare)return conflict('CARE_GATE_ACTOR_MISMATCH');
 if(patient.canStartCare!==expected.canStartCare)return conflict('CARE_GATE_EXPECTATION_MISMATCH');
 if(patient.canStartCare&&(decision!=='ACCEPTED'||clearance!==true))
  return conflict('START_GRANTED_WITHOUT_ACCEPTANCE_AND_FINANCE');
 const gate=input.startGate;
 if(!gate||gate.provenance!=='SERVER'||typeof gate.canStartCare!=='boolean')
  return missing('LIVE_SERVER_START_GATE_PROOF_REQUIRED');
 if(gate.canStartCare!==patient.canStartCare)return conflict('SERVER_START_GATE_CONTRADICTION');
 if(gate.operation==='START_ATTEMPT'&&
    ((gate.canStartCare&&gate.httpStatus!==200)||(!gate.canStartCare&&gate.httpStatus!==409)))
  return conflict('START_ATTEMPT_HTTP_MISMATCH');
 const compensation=patient.compensationStatus;
 if(!Object.hasOwn(patient,'compensationStatus')||!Object.hasOwn(professional,'compensationStatus'))
  return missing('COMPENSATION_FIELD_REQUIRED');
 if(compensation!==null&&compensation!==undefined&&
   !['PENDING','FAILED','PARTIAL','SUCCEEDED'].includes(compensation))
  return conflict('UNKNOWN_COMPENSATION_STATUS');
 if(compensation!==professional.compensationStatus)return conflict('COMPENSATION_ACTOR_MISMATCH');
 if(Object.hasOwn(expected,'compensationStatus')&&compensation!==expected.compensationStatus)
  return conflict('COMPENSATION_EXPECTATION_MISMATCH');
 const finance=input.finance||{};
 const financeResult=reconcileFinance(finance,spec,appointmentId,expected,clearance);
 if(financeResult.status!=='PASS')return financeResult;
 if(compensation!==null&&compensation!==undefined){
  if(!finance.compensation?.id||finance.compensation.appointmentId!==appointmentId)
   return missing('COMPENSATION_JOB_EVIDENCE_REQUIRED');
  if(finance.compensation.status!==compensation)return conflict('COMPENSATION_JOB_STATUS_MISMATCH');
  const sources=[];
  if(finance.paymentIntent?.status==='SUCCEEDED')
   sources.push({sourceType:'CARD_PAYMENT',amountMinor:finance.paymentIntent.amountMinor});
  if(spec.insurance&&finance.insurer?.status==='APPROVED'&&finance.insurer.insurerMinor>0)
   sources.push({sourceType:'INSURANCE_AUTHORIZATION',amountMinor:finance.insurer.insurerMinor});
  if(!Array.isArray(finance.compensation.jobs)||finance.compensation.jobs.length<sources.length)
   return missing('ALL_COMPENSATION_SOURCE_JOBS_REQUIRED');
  if(finance.compensation.jobs.length!==sources.length)
   return conflict('UNEXPECTED_COMPENSATION_SOURCE_JOB');
  for(const source of sources){
   const matched=finance.compensation.jobs.filter(j=>j.sourceType===source.sourceType);
   if(matched.length!==1)return conflict('COMPENSATION_SOURCE_DUPLICATED_OR_MISSING');
   const job=matched[0];
   if(!job.id||job.appointmentId!==appointmentId||job.amountMinor!==source.amountMinor||
      job.currency!==finance.invoice.currency)return conflict('COMPENSATION_JOB_AMOUNT_OR_OWNER_MISMATCH');
   if(!['PENDING','PROCESSING','FAILED','SUCCEEDED'].includes(job.status))
    return missing('COMPENSATION_JOB_STATUS_REQUIRED');
  }
  if(compensation==='SUCCEEDED'&&!finance.compensation.jobs.every(j=>j.status==='SUCCEEDED'))
   return conflict('COMPENSATION_SUCCESS_WITH_UNFINISHED_SOURCE');
  if(compensation==='PARTIAL'&&!(finance.compensation.jobs.some(j=>j.status==='SUCCEEDED')&&
      finance.compensation.jobs.some(j=>j.status!=='SUCCEEDED')))
   return conflict('COMPENSATION_PARTIAL_WITHOUT_MIXED_SOURCES');
 }
 if(decision==='DECLINED'&&
   (finance.paymentIntent?.status==='SUCCEEDED'||spec.insurance&&finance.insurer?.status==='APPROVED')&&
   compensation==null)return conflict('DECLINE_WITHOUT_COMPENSATION');
 if(!input.audit?.decisionEventId||input.audit.appointmentId!==appointmentId)
  return missing('PERSISTED_DECISION_AUDIT_EVENT_REQUIRED');
 const visuals=verifyVisualBundle(input,spec,options);
 if(visuals.status!=='PASS')return visuals;
 return result('PASS','READ_ONLY_SIGNED_EVIDENCE_RECONCILED');
}

module.exports={scenarioFor,safeEvidenceName,verifyScreenshotFile,verifyVisualBundle,capturePayload,reconcileProfessionalEvidence};
