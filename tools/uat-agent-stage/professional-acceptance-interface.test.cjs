'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {validateRunPreflight}=require('./uat-preflight.cjs');

const appointmentId='32f36c52-c33f-48a7-aadc-67c6f13bce10';
const runId='c5da0427-d53a-4a66-ab18-3b1d5d285947';
const prior={id:runId,state:'DONE',planDigest:'plan-123',
 appointments:{'MED-C01':appointmentId},createdAppointments:{
  'MED-C01':{id:appointmentId,createdForUAT:true}
 },caseResults:[{id:'MED-C01',status:'PASS'}]};
const base=()=>({caseIds:['MED-C01'],phase:'professional_acceptance_readonly',
 prepareFixtures:false,planDigest:'plan-123',previousRunId:runId,previousRun:prior,
 checkpointId:'',appointments:{},passwords:{patient:'test',doctor:'test'}});
const check=input=>validateRunPreflight(input);

test('a completed, V4 synthetic, same-plan source can be inspected read-only',()=>{
 const r=check(base());assert.equal(r.ready,true,JSON.stringify(r.errors));
 assert.equal(r.mode,'PROFESSIONAL_ACCEPTANCE_READ_ONLY');
});

test('the read-only phase rejects writes, manual appointments and stale checkpoints',()=>{
 for(const change of [
  {prepareFixtures:true},
  {appointments:{'MED-C01':appointmentId}},
  {checkpointId:'a-retired-financial-checkpoint'}
 ]){
  const r=check({...base(),...change});assert.equal(r.ready,false,JSON.stringify(change));
 }
});

test('the read-only phase requires matching synthetic ownership, run and plan',()=>{
 for(const change of [
  {previousRun:null},
  {previousRunId:'d2bb828c-0ef6-4b9b-a6be-6d92247c8d3c'},
  {planDigest:'other-plan'},
  {previousRun:{...prior,state:'RUNNING'}},
  {previousRun:{...prior,createdAppointments:{'MED-C01':{id:appointmentId,createdForUAT:false}}}},
  {previousRun:{...prior,appointments:{'MED-C01':'a-different-appointment'}}}
 ]){
  assert.equal(check({...base(),...change}).ready,false,JSON.stringify(change));
 }
});

test('case authorization and both scoped actor credentials are mandatory',()=>{
 for(const change of [
  {caseIds:['MED-T05']},
  {caseIds:['MED-C01','MED-T05']},
  {caseIds:['MED-C01','OTH-H01']},
  {passwords:{patient:'test'}},
  {passwords:{doctor:'test'}}
 ]){
  assert.equal(check({...base(),...change}).ready,false,JSON.stringify(change));
 }
});

test('HTTP route and web interface expose the exact protected read-only phase',()=>{
 const server=fs.readFileSync(path.join(__dirname,'server.cjs'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,'public/index.html'),'utf8');
 const js=fs.readFileSync(path.join(__dirname,'public/app.js'),'utf8');
 assert.match(server,/phase==='professional_acceptance_readonly'/);
 assert.match(server,/previousRun=getRun\(q\.body\?\.previousRunId/);
 assert.match(server,/planDigest:plan\.digest/);
 assert.match(html,/<option value="professional_acceptance_readonly">/);
 assert.match(js,/if\(\$\('runPhase'\)\.value==='professional_acceptance_readonly'\)/);
 assert.match(js,/\$\('prepareFixtures'\)\.checked/);
});
