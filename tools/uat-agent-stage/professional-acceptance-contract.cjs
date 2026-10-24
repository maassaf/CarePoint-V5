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
  if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
   return conflict('SCREENSHOT_NOT_PNG');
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
function reconcileProfessionalEvidence(input,expected){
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
 if(!compensation||!professional.compensationStatus)return missing('COMPENSATION_STATUS_REQUIRED');
 if(compensation!==professional.compensationStatus)return conflict('COMPENSATION_ACTOR_MISMATCH');
 if(expected.compensationStatus&&compensation!==expected.compensationStatus)
  return conflict('COMPENSATION_EXPECTATION_MISMATCH');
 const finance=input.finance||{};
 if(!finance.invoice?.id||finance.invoice.appointmentId!==appointmentId)
  return missing('INVOICE_CORRELATION_REQUIRED');
 if(!finance.paymentIntent?.id||!finance.paymentIntent?.status)
  return missing('PAYMENT_INTENT_PROOF_REQUIRED');
 if(finance.paymentIntent.status==='SUCCEEDED'&&
    (!finance.receipt?.id||finance.receipt.paymentIntentId!==finance.paymentIntent.id))
  return missing('PAID_INTENT_RECEIPT_CORRELATION_REQUIRED');
 if(spec.insurance&&(!finance.insurer?.id||finance.insurer.appointmentId!==appointmentId))
  return missing('INSURER_AUTHORIZATION_CORRELATION_REQUIRED');
 if(expected.compensationStatus&&expected.compensationStatus!=='NOT_REQUIRED'){
  if(!finance.compensation?.id||finance.compensation.appointmentId!==appointmentId)
   return missing('COMPENSATION_JOB_EVIDENCE_REQUIRED');
  if(finance.compensation.status!==compensation)return conflict('COMPENSATION_JOB_STATUS_MISMATCH');
 }
 if(!input.audit?.decisionEventId||input.audit.appointmentId!==appointmentId)
  return missing('PERSISTED_DECISION_AUDIT_EVENT_REQUIRED');
 if(!Array.isArray(input.screenshots)||!input.screenshots.length)
  return missing('AUTHENTICATED_SCREENSHOT_WITH_HASH_REQUIRED');
 const evidenceChecks=input.screenshots.map(e=>verifyScreenshotFile(input.evidenceDir,e,input.caseId));
 if(evidenceChecks.some(e=>e.status==='FAIL'))return evidenceChecks.find(e=>e.status==='FAIL');
 if(!evidenceChecks.some(e=>e.status==='PASS'))return evidenceChecks[0];
 return result('PASS','READ_ONLY_EVIDENCE_RECONCILED');
}

module.exports={scenarioFor,safeEvidenceName,verifyScreenshotFile,reconcileProfessionalEvidence};
