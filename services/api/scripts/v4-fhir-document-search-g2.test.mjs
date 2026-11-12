// G2 FHIR document search exact patient-scope, paging, source caps and consent handoff.
// Source-loaded production FhirDocumentsService and FhirSearchSupportService.
// Synthetic DocumentsService collaborators, no real patient data, DB or network.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';

const require=createRequire(import.meta.url);
const modules=createRequire(path.join(process.env.CP_TEST_DEPENDENCY_ROOT || process.cwd(),'package.json'));
const ts=modules('typescript');
const nest=modules('@nestjs/common');
modules('reflect-metadata');
function load(relative,imports){
 const filename=fileURLToPath(new URL(relative,import.meta.url));
 const compiled=ts.transpileModule(readFileSync(filename,'utf8'),{fileName:filename,reportDiagnostics:true,
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
 assert.deepEqual((compiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
 const mod={exports:{}};
 vm.runInThisContext('(function(require,module,exports){\n'+compiled.outputText+'\n})',{filename})(
  name=>{if(!Object.hasOwn(imports,name))throw Error('Unexpected FHIR import '+name);return imports[name]},mod,mod.exports);
 return mod.exports;
}
const {FhirSearchSupportService}=load('../src/modules/fhir/fhir-search-support.service.ts',{'@nestjs/common':nest});
const {FhirDocumentsService}=load('../src/modules/fhir/fhir-documents.service.ts',{
 '@nestjs/common':nest,
 '../../infrastructure/audit/audit.service':{DatabaseAuditService:class DatabaseAuditService {}},
 '../documents/documents.service':{DocumentsService:class DocumentsService {}},
 '../documents/documents-imaging-interop.service':{DocumentsImagingInteropService:class DocumentsImagingInteropService {}},
 './fhir-search-support.service':{FhirSearchSupportService},
});
const patient={accountId:'synthetic-patient-account',role:'PATIENT',sessionId:'synthetic-patient-session'};
const doctor={accountId:'synthetic-doctor-account',role:'DOCTOR',sessionId:'synthetic-doctor-session'};
const date=new Date('2026-01-01T12:00:00.000Z');
function doc(i,{release=true}={}){
 return {id:'synthetic-document-'+i,patientId:'P1',providerId:'PRACT1',encounterRef:'ENC1',
  orderId:null,kind:'LAB_REPORT',status:'AVAILABLE',storageMode:'EXTERNAL_REFERENCE',
  mediaType:'application/pdf',byteLength:2048,releasedToPatient:release,releasedAt:release?date:null,
  createdAt:date,accessBasis:'PATIENT_SELF',
  metadata:{title:'Synthetic lab report '+i,privatePayload:'NEVER_EXPOSE_CLINICAL_CONTENT'}};
}
function report(i){
 return {id:'synthetic-report-'+i,patientId:'P1',providerId:'PRACT1',encounterRef:'ENC1',
  documentId:null,type:'PATHOLOGY',status:i%2?'DRAFT':'FINAL',finalizedAt:date,
  releasedAt:date,createdAt:date,accessBasis:'PATIENT_SELF',data:{findings:'Synthetic finding '+i}};
}
function fixture({documentCount=6,reportCount=6,documentPatient='P1',reportPatient='P1',
 providerAccess=true}={}){
 const calls=[];
 const documents=Array.from({length:documentCount},(_,i)=>doc(i));
 const reports=Array.from({length:reportCount},(_,i)=>report(i));
 const fake={
  async patientDocuments(p){calls.push(['patientDocuments',p.accountId]);return {patientId:documentPatient,accessBasis:'PATIENT_SELF',items:documents}},
  async patientDiagnosticReports(p){calls.push(['patientDiagnosticReports',p.accountId]);return {patientId:reportPatient,accessBasis:'PATIENT_SELF',items:reports}},
  async providerPatientDocuments(p,id){
   calls.push(['providerPatientDocuments',id]);
   if(!providerAccess)throw new nest.ForbiddenException('No treatment relationship');
   return {patientId:id,accessBasis:'TREATMENT_RELATIONSHIP',items:documents};
  },
  async providerPatientDiagnosticReports(p,id){
   calls.push(['providerPatientDiagnosticReports',id]);
   if(!providerAccess)throw new nest.ForbiddenException('No treatment relationship');
   return {patientId:id,accessBasis:'TREATMENT_RELATIONSHIP',items:reports};
  },
 };
 const audit={async write(event){calls.push(['audit',event])}};
 const service=new FhirDocumentsService(fake,{},audit,new FhirSearchSupportService());
 return {service,calls,documents,reports,
  document:(p=patient,q={})=>service.documentReferences(p,{patient:'Patient/P1',...q}),
  diagnostic:(p=patient,q={})=>service.diagnosticReports(p,{patient:'Patient/P1',...q}),
 };
}
const deny=async(prom,status)=>assert.rejects(prom,e=>e?.getStatus?.()===status);
const auditEntries=calls=>calls.filter(x=>x[0]==='audit').map(x=>x[1]);
const docsRead=calls=>calls.filter(x=>x[0]==='patientDocuments'||x[0]==='providerPatientDocuments').length;
const diagnosticRead=calls=>calls.filter(x=>x[0]==='patientDiagnosticReports'||x[0]==='providerPatientDiagnosticReports').length;

test('DocumentReference default count 20 returns exact resources and safe attachment metadata',async()=>{
 const f=fixture({documentCount:26});const bundle=await f.document();
 assert.equal(bundle.total,26);assert.equal(bundle.entry.length,20);
 assert.equal(bundle.entry[0].resource.resourceType,'DocumentReference');
 assert.equal(JSON.stringify(bundle).includes('NEVER_EXPOSE_CLINICAL_CONTENT'),false);
 assert.ok(bundle.link.some(x=>x.relation==='next'));
});
test('DiagnosticReport search paginates to 20 and preserves FHIR resource type',async()=>{
 const f=fixture({reportCount:36});const b=await f.diagnostic();
 assert.equal(b.total,36);assert.equal(b.entry.length,20);
 assert.equal(b.entry[0].resource.resourceType,'DiagnosticReport');
});
test('DocumentReference _count 100 is a valid maximum',async()=>{
 const b=await fixture({documentCount:125}).document(patient,{_count:'100'});
 assert.equal(b.total,125);assert.equal(b.entry.length,100);
});
test('DiagnosticReport _count 101 is rejected before document DB fetch',async()=>{
 const f=fixture();await deny(f.diagnostic(patient,{_count:'101'}),400);
 assert.equal(diagnosticRead(f.calls),0);
});
test('DocumentReference _count 101 is rejected before document DB fetch',async()=>{
 const f=fixture();await deny(f.document(patient,{_count:'101'}),400);
 assert.equal(docsRead(f.calls),0);
});
test('DiagnosticReport _count negative/scientific/repeated are invalid',async()=>{
 for(const bad of ['-1','1e2',['20','100']])await deny(fixture().diagnostic(patient,{_count:bad}),400);
});
test('DocumentReference _count zero/noninteger/repeated are invalid',async()=>{
 for(const bad of ['0','1.5',['10','20']])await deny(fixture().document(patient,{_count:bad}),400);
});
test('DocumentReference _offset 10000 is valid and returns empty page with previous link',async()=>{
 const b=await fixture().document(patient,{_offset:'10000'});
 assert.equal(b.total,6);assert.equal(b.entry.length,0);
 assert.ok(b.link.some(x=>x.relation==='previous'));
});
test('DiagnosticReport _offset 10001 is rejected',async()=>deny(fixture().diagnostic(patient,{_offset:'10001'}),400));
test('DocumentReference unknown parameter is rejected before data lookup',async()=>{
 const f=fixture();await deny(f.document(patient,{_sort:'secret'}),400);assert.equal(docsRead(f.calls),0);
});
test('DiagnosticReport repeated patient selector is rejected',async()=>deny(fixture().diagnostic(patient,{patient:['Patient/P1','Patient/P2']}),400));
test('DocumentReference missing patient selector is rejected',async()=>deny(fixture().document(patient,{patient:''}),400));
test('DiagnosticReport final status filters 3 of 6 synthetic reports',async()=>{
 const b=await fixture().diagnostic(patient,{status:'final'});
 assert.equal(b.total,3);assert.equal(b.entry.length,3);
 assert.ok(b.entry.every(x=>x.resource.status==='final'));
});
test('DiagnosticReport preliminary status filters 3 synthetic draft reports',async()=>{
 const b=await fixture().diagnostic(patient,{status:'preliminary'});
 assert.equal(b.total,3);
 assert.ok(b.entry.every(x=>x.resource.status==='preliminary'));
});
test('DocumentReference current status returns all six documents',async()=>{
 const b=await fixture().document(patient,{status:'current'});assert.equal(b.total,6);
});
test('DocumentReference superseded status returns no resources',async()=>{
 const b=await fixture().document(patient,{status:'superseded'});assert.equal(b.total,0);
});
test('DiagnosticReport unsupported status rejected before data lookup',async()=>{
 const f=fixture();await deny(f.diagnostic(patient,{status:'private'}),400);assert.equal(diagnosticRead(f.calls),0);
});
test('DocumentReference unsupported status rejected before data lookup',async()=>{
 const f=fixture();await deny(f.document(patient,{status:'unknown'}),400);assert.equal(docsRead(f.calls),0);
});
test('DiagnosticReport OR status bar rejected',async()=>deny(fixture().diagnostic(patient,{status:'final|preliminary'}),400));
test('DocumentReference exactly 499 authorized source items is accepted',async()=>{
 const b=await fixture({documentCount:499}).document(patient,{_offset:'490',_count:'20'});
 assert.equal(b.total,499);assert.equal(b.entry.length,9);
});
test('DiagnosticReport exactly 499 authorized source items is accepted',async()=>{
 const b=await fixture({reportCount:499}).diagnostic(patient,{_offset:'490',_count:'20'});
 assert.equal(b.total,499);assert.equal(b.entry.length,9);
});
test('DocumentReference 500 capped source records fails closed',async()=>deny(fixture({documentCount:500}).document(),409));
test('DiagnosticReport 500 capped source records fails closed',async()=>deny(fixture({reportCount:500}).diagnostic(),409));
test('Patient cannot search another patient documents',async()=>{
 const f=fixture();await deny(f.document(patient,{patient:'Patient/P2'}),403);
 assert.equal(f.calls.at(-1)[1].action,'FHIR_DOCUMENT_REFERENCE_SEARCH_DENIED');
 assert.equal(auditEntries(f.calls).some(x=>x.action==='FHIR_DOCUMENT_REFERENCE_SEARCH'),false);
});
test('Patient cannot search another patient diagnostic reports',async()=>{
 const f=fixture();await deny(f.diagnostic(patient,{patient:'Patient/P2'}),403);
 assert.equal(f.calls.at(-1)[1].action,'FHIR_DIAGNOSTIC_REPORT_SEARCH_DENIED');
});
test('Professional search delegates access basis to canonical DocumentsService',async()=>{
 const f=fixture();const r=await f.document(doctor);
 assert.equal(r.total,6);
 assert.deepEqual(f.calls[0],['providerPatientDocuments','P1']);
 const a=auditEntries(f.calls)[0];assert.equal(a.purpose,'TREATMENT');
});
test('Professional revoked or absent access basis is propagated as 403',async()=>{
 const f=fixture({providerAccess:false});
 await deny(f.diagnostic(doctor),403);
 assert.equal(auditEntries(f.calls).some(x=>x.result==='SUCCESS'),false);
});
test('FHIR document-search audit contains patient scope and result count',async()=>{
 const f=fixture();const r=await f.document(patient,{status:'current',_count:'2'});
 assert.equal(r.entry.length,2);
 const a=auditEntries(f.calls)[0];
 assert.equal(a.action,'FHIR_DOCUMENT_REFERENCE_SEARCH');
 assert.equal(a.objectId,'P1');assert.equal(a.metadata.count,2);assert.equal(a.metadata.total,6);
 assert.equal(JSON.stringify(a).includes('Synthetic lab report'),false);
});
test('DocumentReference rejects wrong resource prefix in patient reference',async()=>{
 await deny(fixture().document(doctor,{patient:'Observation/P1'}),400);
});
test('DiagnosticReport rejects nested resource path in patient reference',async()=>{
 await deny(fixture().diagnostic(doctor,{patient:'Patient/P1/../P2'}),400);
});
test('DocumentReference rejects whitespace in patient id',async()=>{
 await deny(fixture().document(doctor,{patient:'Patient/invalid patient'}),400);
});
test('DiagnosticReport rejects patient id longer than 128',async()=>{
 await deny(fixture().diagnostic(doctor,{patient:'Patient/'+'x'.repeat(129)}),400);
});
