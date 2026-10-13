import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {totpCode} from '@carepoint/identity';

const e=process.env;
const base='http://carepoint-v4-uat-api-clinic-0456e83e-20261013:4200/api/v1';
const sha='0456e83e5caf784e978569734b090c3f5acde0d4';
assert.equal(e.CAREPOINT_UAT_API_BASE,base);
assert.equal(e.CAREPOINT_UAT_EXPECTED_SHA,sha);
assert.equal(e.CAREPOINT_UAT_CLINIC_CONFIRM,'RUN_AUTHENTICATED_SYNTHETIC_CLINIC_START_ONLY');
assert.equal(new URL(e.DATABASE_URL??'postgresql://x:x@localhost/denied').pathname.slice(1),'carepoint_v4_uat_20261012');
assert.equal(e.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(e.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(e.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
const db=new PrismaClient();
let count=0;
function pass(label,code){count++;console.log('PASS',label,'HTTP',code)}
async function request(path,{method='GET',token,body}={}){
 const r=await fetch(base+path,{
  method,redirect:'manual',
  headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},
  body:body?JSON.stringify(body):undefined,
  signal:AbortSignal.timeout(10000)
 });
 return {status:r.status,body:await r.json().catch(()=>({}))};
}
async function loginPatient(letter){
 const result=await request('/iam/login',{method:'POST',body:{
  email:'pilot.patient.'+letter+'@uat.carepoint.test',
  password:e.CAREPOINT_PILOT_FIXTURE_PASSWORD
 }});
 assert.equal(result.status,201);
 assert.ok(result.body.accessToken);
 pass('PATIENT_'+letter.toUpperCase()+'_AUTHENTICATED',201);
 return result.body.accessToken;
}
async function loginDoctor(){
 const login=await request('/iam/login',{method:'POST',body:{
  email:'pilot.doctor.clinicstart@uat.carepoint.test',
  password:e.CAREPOINT_PILOT_FIXTURE_PASSWORD
 }});
 assert.equal(login.status,201);
 assert.ok(login.body.challengeId&&!login.body.accessToken);
 pass('DOCTOR_PASSWORD_SESSION_REQUIRES_MFA',201);
 const challengeId=login.body.challengeId;
 const enrollment=await request('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId}});
 assert.equal(enrollment.status,201);
 assert.match(enrollment.body.secret??'',/^[A-Z2-7]{16,}$/);
 const verified=await request('/iam/mfa/verify',{method:'POST',body:{
  challengeId,code:totpCode(enrollment.body.secret)
 }});
 assert.equal(verified.status,201);
 assert.ok(verified.body.accessToken);
 assert.match(verified.body.sessionId??'',/^sesmfa_/);
 pass('DOCTOR_MFA_ASSURED_AUTHENTICATION',201);
 return verified.body.accessToken;
}

async function main(){
 const health=await request('/health/ready');
 assert.equal(health.status,200);
 assert.equal(health.body.release?.sha,sha);
 assert.equal(health.body.dependencies?.postgres,true);
 assert.equal(health.body.dependencies?.redis,true);
 pass('EXACT_PRIVATE_API_SHA_POSTGRES_REDIS',200);
 const [paid,unpaid]=await Promise.all([
  db.appointment.findFirst({where:{idempotencyKey:'uat-clinic-start-zero-paid-20261013'},include:{}}),
  db.appointment.findFirst({where:{idempotencyKey:'uat-clinic-start-unpaid-20261013'},include:{}})
 ]);
 assert.ok(paid?.id&&unpaid?.id);
 const invoices=await db.invoice.findMany({where:{appointmentId:{in:[paid.id,unpaid.id]}}});
 assert.equal(invoices.find(i=>i.appointmentId===paid.id)?.status,'PAID');
 assert.equal(invoices.find(i=>i.appointmentId===paid.id)?.totalMinor,0);
 assert.equal(invoices.find(i=>i.appointmentId===unpaid.id)?.status,'OPEN');
 assert.equal(invoices.find(i=>i.appointmentId===unpaid.id)?.balanceDueMinor,2500);
 const existing=await db.auditEvent.count({where:{
  action:'CLINICAL_CARE_STARTED',objectType:'APPOINTMENT',objectId:{in:[paid.id,unpaid.id]}
 }});
 assert.equal(existing,0,'One-shot clinic test already started; refuse replay');
 pass('SYNTHETIC_BILLING_PRECONDITIONS_AND_NO_PRIOR_START','DB');
 const [doc,patientB,patientA]=await Promise.all([
  loginDoctor(),loginPatient('b'),loginPatient('a')
 ]);
 const route=id=>'/clinical/appointments/'+id+'/start';
 const records=id=>'/clinical/appointments/'+id+'/records';
 const note={chiefComplaint:'UAT NONCLINICAL TEST ONLY - DO NOT USE IN CARE',
  subjective:'Synthetic verification of payment-gated clinic start'};
 const anon=await request(route(paid.id),{method:'POST'});
 assert.equal(anon.status,401);
 pass('ANONYMOUS_CLINIC_START_DENIED',401);
 const patientAttempt=await request(route(paid.id),{method:'POST',token:patientB});
 assert.ok([403,404].includes(patientAttempt.status));
 pass('PATIENT_CANNOT_START_CLINIC',patientAttempt.status);
 const before=await request(records(paid.id),{method:'POST',token:doc,body:note});
 assert.equal(before.status,409);
 pass('CLINICAL_RECORD_REJECTED_BEFORE_AUDITED_START',409);
 const blocked=await request(route(unpaid.id),{method:'POST',token:doc});
 assert.equal(blocked.status,409);
 assert.match(JSON.stringify(blocked.body),/PATIENT_PAYMENT_PENDING/);
 pass('UNPAID_CLINIC_START_BLOCKED',409);
 const unpaidWrite=await request(records(unpaid.id),{method:'POST',token:doc,body:note});
 assert.equal(unpaidWrite.status,409);
 pass('UNPAID_CLINICAL_RECORD_BLOCKED',409);
 const started=await request(route(paid.id),{method:'POST',token:doc});
 assert.equal(started.status,201);
 assert.equal(started.body.status,'CARE_STARTED');
 assert.equal(started.body.alreadyStarted,false);
 assert.ok(started.body.startedAt);
 pass('PAID_ZERO_CHARGE_CLINIC_START_AUDITED',201);
 const second=await request(route(paid.id),{method:'POST',token:doc});
 assert.equal(second.status,201);
 assert.equal(second.body.alreadyStarted,true);
 assert.equal(second.body.startedAt,started.body.startedAt);
 pass('REPEATED_START_IDEMPOTENT',201);
 const [retryA,retryB]=await Promise.all([
  request(route(paid.id),{method:'POST',token:doc}),
  request(route(paid.id),{method:'POST',token:doc})
 ]);
 assert.equal(retryA.status,201);
 assert.equal(retryB.status,201);
 assert.equal(retryA.body.alreadyStarted,true);
 assert.equal(retryB.body.alreadyStarted,true);
 pass('PARALLEL_IDEMPOTENT_RETRIES_AFTER_START',201);
 const wrote=await request(records(paid.id),{method:'POST',token:doc,body:note});
 assert.equal(wrote.status,201);
 assert.ok(wrote.body.id);
 pass('CLINICAL_RECORD_ALLOWED_AFTER_CLEARANCE_AND_START',201);
 const alien=await request('/clinical/appointments/'+paid.id,{token:patientA});
 assert.ok([403,404].includes(alien.status));
 pass('OTHER_PATIENT_CANNOT_VIEW_SYNTHETIC_ENCOUNTER',alien.status);
 const audited=await db.auditEvent.findMany({where:{
  action:'CLINICAL_CARE_STARTED',objectType:'APPOINTMENT',objectId:{in:[paid.id,unpaid.id]}
 },select:{objectId:true,actorId:true}});
 assert.equal(audited.length,1,'Exactly one persisted started event across both appointments');
 assert.equal(audited[0].objectId,paid.id);
 assert.ok(audited[0].actorId);
 pass('PERSISTED_AUDIT_ONE_START_AND_NONE_FOR_UNPAID','DB');
 const unpaidClinicalRecords=await db.clinicalRecord.count({where:{encounterRef:unpaid.id}});
 assert.equal(unpaidClinicalRecords,0);
 pass('PERSISTED_UNPAID_ENCOUNTER_HAS_NO_CLINICAL_WRITES','DB');
 console.log('RESULT REAL_AUTHENTICATED_CLINIC_START_UAT '+count+'/'+count+' PASS');
}
main().catch(error=>{
 console.error('FAIL REAL_AUTHENTICATED_CLINIC_START_UAT',error.name,String(error.message).slice(0,180));
 process.exitCode=1;
}).finally(()=>db.$disconnect());
