'use strict';

// Planning ledger, not a runnable fixture importer. Unknown product support
// and missing evidence must never silently become an executable UAT PASS.
const MODALITIES=Object.freeze([
 {name:'TELEMEDICINE',id:'TEL',label:'Teleconsulta'},
 {name:'CLINIC',id:'CLI',label:'En clínica'},
 {name:'HOME_VISIT',id:'HOM',label:'En domicilio'}
]);
const FINANCE=Object.freeze([
 {name:'CARD',id:'CARD',label:'Tarjeta'},
 {name:'CASH',id:'CASH',label:'Efectivo, sujeto a soporte V4'},
 {name:'INSURANCE_100',id:'INS100',label:'Seguro 100%'},
 {name:'INSURANCE_70_30',id:'INS7030',label:'Seguro 70/30'}
]);
const DECISIONS=Object.freeze([
 {name:'ACCEPT',id:'ACCEPT',label:'Aceptación profesional'},
 {name:'DECLINE_BEFORE_PAYMENT',id:'PRE',label:'Rechazo antes del pago'},
 {name:'DECLINE_AFTER_PAYMENT',id:'POST',label:'Rechazo tras el pago/autorización'}
]);

function buildMatrix(){
 const rows=[];
 for(const modality of MODALITIES)for(const finance of FINANCE)for(const decision of DECISIONS){
  const accepted=decision.name==='ACCEPT';
  const before=decision.name==='DECLINE_BEFORE_PAYMENT';
  const requirements=[
   'prior run-owned synthetic appointment',
   'patient/provider scoped agendas',
   'provider identity and immutable decision audit',
   'server start gate HTTP result',
   'authenticated screenshots with SHA-256'
  ];
  if(accepted)requirements.push('finance clearance before care start','modality-specific care gate');
  else if(before)requirements.push('absence of charge and insurer authorization','server denial of care start');
  else requirements.push('captured payment or insurer authorization',
   'compensation status and source jobs','server denial of care start');
  if(finance.name.startsWith('INSURANCE'))requirements.push('insurer share and patient copay reconciliation');
  if(modality.name==='HOME_VISIT')requirements.push('synthetic serviceable home address and arrival authorization');
  rows.push({
   id:`PA-${modality.id}-${finance.id}-${decision.id}`,
   modality:modality.name,modalityLabel:modality.label,
   finance:finance.name,financeLabel:finance.label,
   decision:decision.name,decisionLabel:decision.label,
   expectedDecisionStatus:accepted?'ACCEPTED':'DECLINED',
   expectedCanStartCare:accepted?'CONDITIONAL':'FALSE',
   expectedFinancialResult:accepted?'AUTHORITATIVE_CLEARANCE':before?
    'NO_CHARGE_OR_AUTHORIZATION':'COMPENSATION_RECONCILED',
   support:'UNVERIFIED',status:'NOT_RUN',agentExecutionStatus:'NOT_AVAILABLE',
   evidenceRequired:requirements.join('; '),
   runId:'',appointmentId:'',patientId:'',providerId:'',invoiceId:'',
   paymentId:'',insurerAuthorizationId:'',compensationId:'',decisionEventId:'',
   gateHttpStatus:'',visualSha256:'',evidenceUrl:'',blocker:'Await V4 support and release verification'
  });
 }
 return rows;
}

function validateMatrixCoverage(rows){
 const expected=new Map(buildMatrix().map(r=>[r.id,r]));
 const seen=new Set(),duplicates=[],unsupported=[];
 for(const row of Array.isArray(rows)?rows:[]){
  const key=row?.id;
  const spec=expected.get(key);
  if(!spec||row.modality!==spec.modality||row.finance!==spec.finance||
     row.decision!==spec.decision){
   unsupported.push(String(key||'MISSING_ID'));continue;
  }
  if(seen.has(key))duplicates.push(key);
  else seen.add(key);
 }
 const missing=[...expected.keys()].filter(key=>!seen.has(key));
 return {complete:duplicates.length===0&&missing.length===0&&unsupported.length===0,
  duplicates,missing,unsupported};
}

module.exports={buildMatrix,validateMatrixCoverage};
