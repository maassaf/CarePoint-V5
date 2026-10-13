/**
 * In-memory clinic start unit tests running the real ClinicalService TypeScript.
 * Uses no database, network, identities or signing keys.
 */
const assert = require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const {ConflictException}=require('@nestjs/common');
const servicePath='/app/services/api/src/modules/clinical/clinical.service.ts';
let gateActive=true;
let gateBlocked=false;
const mockGate={
 scheduledCareFinancialGateEnabled:()=>gateActive,
 assertScheduledCareFinancialClearance:async(_tx,a)=>{
   if(!['CLINIC','HOME_VISIT'].includes(a.modality))throw new ConflictException('Wrong modality');
   if(gateBlocked)throw new ConflictException('Financial clearance required');
 },
};
const previousLoad=Module._load;
Module._load=function(id,parent,isMain){
 if(id==='../../infrastructure/prisma/prisma.module')return{PrismaService:class{}};
 if(id==='../../infrastructure/audit/audit.service')return{DatabaseAuditService:class{}};
 if(id==='./clinical-envelope.service')return{ClinicalEnvelopeService:class{}};
 if(id==='./encounter-addenda.service')return{EncounterAddendaService:class{}};
 if(id==='../telehealth/scheduled-care-financial-gate')return mockGate;
 return previousLoad.apply(this,arguments);
};
let ClinicalService;
try {
 const source=fs.readFileSync(servicePath,'utf8');
 const compiled=ts.transpileModule(source,{fileName:servicePath,compilerOptions:{
   module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true,
   emitDecoratorMetadata:false,esModuleInterop:true
 }});
 const local=new Module(servicePath,module);
 local.filename=servicePath;
 local.paths=Module._nodeModulePaths('/app/services/api/src/modules/clinical');
 local._compile(compiled.outputText,servicePath);
 ClinicalService=local.exports.ClinicalService;
} finally {Module._load=previousLoad;}

function fixture(options={}){
 gateActive=options.gateActive??true;
 gateBlocked=options.gateBlocked??false;
 let appointment={id:'synthetic-appointment',providerId:'provider-test',patientId:'patient-test',
   serviceId:'service-test',status:'CONFIRMED',modality:'CLINIC',...options.appointment};
 let provider={id:'provider-test',status:'ACTIVE',class:'DOCTOR',...options.provider};
 let starts=[];
 let statements=[];
 let priorRecords=options.priorRecords??0;
 let queue=Promise.resolve();
 const tx={
   async $queryRaw(){statements.push('LOCK_APPOINTMENT');return[{id:appointment.id}];},
   appointment:{async findUnique(){statements.push('READ_APPOINTMENT');return appointment;}},
   auditEvent:{async findFirst({where}={}){statements.push('READ_START_EVENT');return starts.find(e=>!where?.actorId||where.actorId===e.actorId)??null;}},
   clinicalRecord:{async count(){statements.push('READ_PRIOR_CLINICAL_RECORDS');return priorRecords;}},
 };
 const prisma={
   provider:{async findUnique(){return provider;}},
   appointment:{async findUnique(){return appointment;}},
   async $transaction(callback,{isolationLevel}){
     assert.equal(isolationLevel,'Serializable');
     const earlier=queue;let release;
     queue=new Promise(resolve=>{release=resolve;});
     await earlier;
     try {return await callback(tx);} finally{release();}
   },
 };
 const audit={
   async reserveIntegrityChainForSerializableTransaction(){statements.push('AUDIT_LOCK');},
   async writeClinicalInTransaction(_tx,input){
     statements.push('AUDIT_APPEND');
     assert.equal(input.action,'CLINICAL_CARE_STARTED');
     assert.equal(input.actorId,'doctor-test');
     starts.push({id:'event-'+starts.length,actorId:input.actorId,occurredAt:new Date('2026-10-13T12:00:00Z')});
   },
 };
 const service=new ClinicalService(prisma,audit,{},{}),principal={accountId:'doctor-test',role:'DOCTOR'};
 return {service,principal,starts,statements,appointment,provider,
  revokeFinancialClearance(){gateBlocked=true;},
 };
}
const checkStatus=(code)=>(e)=>{assert.equal(e.getStatus?.(),code);return true;};

test('eligible synthetic doctor starts once, second call reuses audited event',async()=>{
 const v=fixture();
 const one=await v.service.startClinicEncounter(v.principal,v.appointment.id);
 const two=await v.service.startClinicEncounter(v.principal,v.appointment.id);
 assert.equal(one.status,'CARE_STARTED');
 assert.equal(one.alreadyStarted,false);
 assert.equal(two.alreadyStarted,true);
 assert.equal(String(two.startedAt),String(one.startedAt));
 assert.equal(v.starts.length,1);
 assert.deepEqual(v.statements.slice(0,4),['AUDIT_LOCK','LOCK_APPOINTMENT','READ_APPOINTMENT','READ_START_EVENT']);
});
test('concurrent synthetic requests emit only one start event',async()=>{
 const v=fixture();
 const results=await Promise.all([
  v.service.startClinicEncounter(v.principal,v.appointment.id),
  v.service.startClinicEncounter(v.principal,v.appointment.id),
 ]);
 assert.deepEqual(results.map(r=>r.alreadyStarted).sort(),[false,true]);
 assert.equal(v.starts.length,1);
});
test('financially uncleared synthetic appointment is denied without audit write',async()=>{
 const v=fixture({gateBlocked:true});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
 assert.equal(v.starts.length,0);
 assert.ok(v.statements.includes('LOCK_APPOINTMENT'));
 assert.ok(!v.statements.includes('AUDIT_APPEND'));
});
test('canceled synthetic clinic appointment is denied',async()=>{
 const v=fixture({appointment:{status:'CANCELLED'}});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
 assert.equal(v.starts.length,0);
});
test('home visit cannot use clinic start endpoint',async()=>{
 const v=fixture({appointment:{modality:'HOME_VISIT'}});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
 assert.equal(v.starts.length,0);
});
test('emergency ambulance cannot use clinic start endpoint',async()=>{
 const v=fixture({appointment:{modality:'EMERGENCY_AMBULANCE'}});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
});
test('wrong healthcare provider cannot start someone else\'s clinic visit',async()=>{
 const v=fixture({provider:{id:'different-provider'}});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(403));
 assert.equal(v.starts.length,0);
});
test('new clinician cannot reuse previous clinician start after reassignment',async()=>{
 const v=fixture();
 await v.service.startClinicEncounter(v.principal,v.appointment.id);
 await assert.rejects(
   ()=>v.service.startClinicEncounter({accountId:'replacement-doctor',role:'DOCTOR'},v.appointment.id),
   checkStatus(409)
 );
 assert.equal(v.starts.length,1);
});
test('feature disabled prevents start and any audit/event access',async()=>{
 const v=fixture({gateActive:false});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
 assert.equal(v.starts.length,0);
 assert.equal(v.statements.length,0);
});
test('patient role is never permitted to start clinical service',async()=>{
 const v=fixture();
 await assert.rejects(()=>v.service.startClinicEncounter({accountId:'patient',role:'PATIENT'},v.appointment.id),checkStatus(403));
 assert.equal(v.starts.length,0);
});


test('legacy clinical notes prevent retroactive audited start',async()=>{
 const v=fixture({priorRecords:1});
 await assert.rejects(()=>v.service.startClinicEncounter(v.principal,v.appointment.id),checkStatus(409));
 assert.equal(v.starts.length,0);
 assert.ok(v.statements.includes('READ_PRIOR_CLINICAL_RECORDS'));
 assert.ok(!v.statements.includes('AUDIT_APPEND'));
});

test('payment reversed after audited start blocks subsequent clinical documentation',async()=>{
 const v=fixture();
 await v.service.startClinicEncounter(v.principal,v.appointment.id);
 v.revokeFinancialClearance();
 await assert.rejects(
  ()=>v.service.writeRecord(v.principal,v.appointment.id,{chiefComplaint:'Synthetic nonclinical note'}),
  checkStatus(409)
 );
 assert.equal(v.starts.length,1);
 assert.ok(!v.statements.includes('AUDIT_APPEND_CLINICAL_RECORD'));
});

test('insurance authorization revoked after audited start blocks finalization',async()=>{
 const v=fixture();
 await v.service.startClinicEncounter(v.principal,v.appointment.id);
 v.revokeFinancialClearance();
 await assert.rejects(
  ()=>v.service.finalizeEncounter(v.principal,v.appointment.id),
  checkStatus(409)
 );
 assert.equal(v.appointment.status,'CONFIRMED');
 assert.equal(v.starts.length,1);
});
