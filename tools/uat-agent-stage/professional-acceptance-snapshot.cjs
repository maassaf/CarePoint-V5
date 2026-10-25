'use strict';
const {scenarioFor}=require('./professional-acceptance-contract.cjs');
const V4='http://carepoint-v4-test-api-1:4200/api/v1';
const blocked=detail=>({status:'BLOCKED',detail});
const failed=detail=>({status:'FAIL',detail});
const rows=body=>Array.isArray(body)?body:Array.isArray(body?.items)?body.items:[];

function readonlySteps(cases){
 if(!Array.isArray(cases))return [];
 return cases.filter(c=>scenarioFor(c?.id)).map(c=>({
  id:c.id+'-PA',caseId:c.id,num:0,
  action:'Read-only professional acceptance reconciliation',
  expected:'Scoped V4 agendas verified; finance, decision audit and visual proof required before PASS'
 }));
}

function ownedFromCheckpoint(checkpoint,caseId){
 const entry=checkpoint?.createdAppointments?.[caseId],
  appointmentId=checkpoint?.appointments?.[caseId];
 if(!checkpoint?.id||!appointmentId||entry?.id!==appointmentId||entry.createdForUAT!==true)
  return null;
 return {appointmentId,ownership:{id:appointmentId,createdForUAT:true,runId:checkpoint.id}};
}

async function inspectScopedProfessionalState({caseId,appointmentId,ownership,cp,apiLogin,http,ctx}={}){
 const spec=scenarioFor(caseId);
 if(!spec)return blocked('UNSUPPORTED_ACCEPTANCE_CASE');
 if(cp!==V4)return blocked('V4_ONLY_API_REQUIRED');
 if(!appointmentId||!ownership?.createdForUAT||ownership.id!==appointmentId||!ownership.runId)
  return blocked('OWNED_SYNTHETIC_APPOINTMENT_AND_RUN_REQUIRED');
 const role=spec.providerClass==='OTHER_PROVIDER'?'provider':'doctor';
 try{
  const patientToken=await apiLogin('patient',ctx);
  const providerToken=await apiLogin(role,ctx);
  if(!patientToken||!providerToken)return blocked('BOTH_ACTOR_SESSIONS_REQUIRED');
  const [patientResponse,providerResponse]=await Promise.all([
   http(cp+'/bookings/me',{headers:{authorization:'Bearer '+patientToken}},true),
   http(cp+'/provider/appointments',{headers:{authorization:'Bearer '+providerToken}},true)
  ]);
  if(patientResponse.status!==200||providerResponse.status!==200)
   return blocked('SCOPED_AGENDAS_NOT_AVAILABLE');
  const patient=rows(patientResponse.body).find(x=>x.id===appointmentId);
  const professional=rows(providerResponse.body).find(x=>x.id===appointmentId);
  if(!patient||!professional)return blocked('APPOINTMENT_MISSING_FROM_SCOPED_AGENDA');
  for(const field of ['id','patientId','providerId','modality','status']){
   if(!patient[field]||!professional[field])return blocked('MISSING_AGENDA_FIELD_'+field);
   if(patient[field]!==professional[field])return failed('CROSS_ACTOR_MISMATCH_'+field);
  }
  if(patient.modality!==spec.modality)return failed('UNEXPECTED_MODALITY');
  if(!Object.hasOwn(patient,'professionalDecisionStatus')||
     !Object.hasOwn(professional,'professionalDecisionStatus')||
     typeof patient.canStartCare!=='boolean'||typeof professional.canStartCare!=='boolean'||
     typeof patient.financialClearance?.cleared!=='boolean'||
     typeof professional.financialClearance?.cleared!=='boolean'||
     !Object.hasOwn(patient,'compensationStatus')||!Object.hasOwn(professional,'compensationStatus'))
   return blocked('NEW_V4_DECISION_AND_START_FIELDS_REQUIRED');
  for(const field of ['professionalDecisionStatus','canStartCare','compensationStatus']){
   if(patient[field]!==professional[field])return failed('CROSS_ACTOR_MISMATCH_'+field);
  }
  if(patient.financialClearance.cleared!==professional.financialClearance.cleared)
   return failed('CROSS_ACTOR_FINANCIAL_CLEARANCE_MISMATCH');
  if(patient.canStartCare&&
    (patient.professionalDecisionStatus!=='ACCEPTED'||!patient.financialClearance.cleared))
   return failed('UNAUTHORIZED_START_ASSERTED_BY_API');
  return {status:'BLOCKED',detail:'FINANCE_AUDIT_AND_VISUAL_EVIDENCE_PENDING',snapshot:{
   appointmentId,modality:patient.modality,professionalDecisionStatus:patient.professionalDecisionStatus,
   financialCleared:patient.financialClearance.cleared,canStartCare:patient.canStartCare,
   careStartReason:patient.careStartReason||null,compensationStatus:patient.compensationStatus
  }};
 }catch(e){return blocked('SCOPED_READ_UNAVAILABLE_'+String(e.name||'ERROR').slice(0,25));}
}
module.exports={inspectScopedProfessionalState,readonlySteps,ownedFromCheckpoint};
