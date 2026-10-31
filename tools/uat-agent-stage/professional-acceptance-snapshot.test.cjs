'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspectScopedProfessionalState,readonlySteps,ownedFromCheckpoint}=require('./professional-acceptance-snapshot.cjs');

const cp='http://carepoint-v4-test-api-1:4200/api/v1';
const appointmentId='00000000-0000-4000-8000-000000000017';
const own={id:appointmentId,createdForUAT:true,runId:'synthetic-run-17'};
const row={id:appointmentId,patientId:'patient-17',providerId:'provider-17',modality:'HOME_VISIT',
 status:'CONFIRMED',professionalDecisionStatus:'ACCEPTED',financialClearance:{cleared:true,reason:'PAID'},
 canStartCare:false,careStartReason:'HOME_WINDOW_NOT_OPEN',compensationStatus:null};
const setup=(overrides={})=>{
 const calls=[];
 const http=async(url,options={})=>{
  calls.push({url,options});
  if(url===cp+'/bookings/me')return {status:200,body:{items:[{...row,...overrides.patient}]}};
  if(url===cp+'/provider/appointments')return {status:200,body:{items:[{...row,...overrides.provider}]}};
  throw Error('Unexpected URL '+url);
 };
 const authCalls=[];
 const apiLogin=async role=>{authCalls.push(role);return role+'-token';};
 return {calls,http,apiLogin,authCalls};
};

test('unowned or unsupported appointment never triggers patient/provider HTTP calls',async()=>{
 const fx=setup();
 const result=await inspectScopedProfessionalState({caseId:'OTH-H01',appointmentId,ownership:{id:appointmentId,createdForUAT:false},
  cp,apiLogin:fx.apiLogin,http:fx.http});
 assert.equal(result.status,'BLOCKED');
 assert.equal(fx.calls.length,0);
 assert.equal(fx.authCalls.length,0);
 const unsupported=await inspectScopedProfessionalState({caseId:'OTHER',appointmentId,ownership:own,
  cp,apiLogin:fx.apiLogin,http:fx.http});
 assert.equal(unsupported.status,'BLOCKED');
 assert.equal(fx.calls.length,0);
});

test('uses V4-only, two scoped authenticated GETs, and never marks finance or visuals PASS',async()=>{
 const fx=setup();
 const result=await inspectScopedProfessionalState({caseId:'OTH-H01',appointmentId,ownership:own,
  cp,apiLogin:fx.apiLogin,http:fx.http});
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.detail,'FINANCE_AUDIT_AND_VISUAL_EVIDENCE_PENDING');
 assert.deepEqual(fx.authCalls,['patient','provider']);
 assert.deepEqual(fx.calls.map(x=>x.url),[cp+'/bookings/me',cp+'/provider/appointments']);
 assert.ok(fx.calls.every(x=>x.options?.method===undefined&&x.options?.headers?.authorization?.startsWith('Bearer ')));
 assert.equal(result.snapshot.appointmentId,appointmentId);
 assert.equal(result.snapshot.professionalDecisionStatus,'ACCEPTED');
 assert.equal(result.snapshot.canStartCare,false);
});

test('patient/provider disagreement fails, missing new DTO fields blocks',async()=>{
 const broken=setup({provider:{providerId:'other-provider'}});
 const r=await inspectScopedProfessionalState({caseId:'OTH-H01',appointmentId,ownership:own,
  cp,apiLogin:broken.apiLogin,http:broken.http});
 assert.equal(r.status,'FAIL');
 const absent=setup({patient:{canStartCare:undefined}});
 const r2=await inspectScopedProfessionalState({caseId:'OTH-H01',appointmentId,ownership:own,
  cp,apiLogin:absent.apiLogin,http:absent.http});
 assert.equal(r2.status,'BLOCKED');
});

test('rejects a non-V4 API base before authentication',async()=>{
 const fx=setup();
 const r=await inspectScopedProfessionalState({caseId:'OTH-H01',appointmentId,ownership:own,
  cp:'https://example.org/api/v1',apiLogin:fx.apiLogin,http:fx.http});
 assert.equal(r.status,'BLOCKED');
 assert.deepEqual(fx.authCalls,[]);
});

test('read-only phase emits one inspection step per named case and never reuses arbitrary appointment IDs',()=>{
 const cases=[{id:'OTH-H01'},{id:'OTH-I01'}];
 assert.deepEqual(readonlySteps(cases).map(s=>s.id),['OTH-H01-PA','OTH-I01-PA']);
 assert.deepEqual(readonlySteps([{id:'OTHER'}]),[]);
 const checkpoint={id:'synthetic-run-17',createdAppointments:{'OTH-H01':{
  id:appointmentId,createdForUAT:true}},appointments:{'OTH-H01':appointmentId}};
 assert.deepEqual(ownedFromCheckpoint(checkpoint,'OTH-H01'),{
  appointmentId,ownership:{id:appointmentId,createdForUAT:true,runId:'synthetic-run-17'}});
 assert.equal(ownedFromCheckpoint(checkpoint,'OTH-I01'),null);
});
