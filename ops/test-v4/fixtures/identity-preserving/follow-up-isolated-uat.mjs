import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {hashPassword,totpCode} from '@carepoint/identity';

const env=process.env;
const base='http://carepoint-v4-uat-api-20261012:4200/api/v1';
const expected='0f97c912040a8a82536c7335afea8a587db2ac0d';
assert.equal(new URL(env.DATABASE_URL??'postgresql://x:x@localhost/invalid').pathname.slice(1),
  'carepoint_v4_uat_20261012');
assert.equal(env.CAREPOINT_UAT_API_BASE,base);
assert.equal(env.CAREPOINT_UAT_EXPECTED_SHA,expected);
assert.equal(env.CAREPOINT_UAT_FOLLOWUP_CONFIRM,'CREATE_AND_RELEASE_SYNTHETIC_UAT_ONLY');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
const doctorEmail='pilot.doctor.followup@uat.carepoint.test';
const targetEmail='pilot.patient.a@uat.carepoint.test';
const otherEmail='pilot.patient.b@uat.carepoint.test';
const appointmentKey='uat-followup-historical-20261013';
const prisma=new PrismaClient();
let tests=0;
const pass=(name,http)=>{tests++;console.log('PASS',name,'HTTP',http);};
async function call(path,{method='GET',token,body}={}){
 const r=await fetch(base+path,{method,redirect:'manual',headers:{
  ...(token?{authorization:'Bearer '+token}:{}),
  ...(body?{'content-type':'application/json'}:{})
 },body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 return {status:r.status,body:await r.json().catch(()=>({}))};
}
async function loginPatient(email) {
 const r=await call('/iam/login',{method:'POST',body:{
  email,password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD,
 }});
 assert.equal(r.status,201);
 assert.ok(r.body.accessToken);
 return r.body.accessToken;
}
async function createSyntheticHistoricalEncounter(){
 const owner=await prisma.user.findUnique({where:{email:targetEmail},include:{patientProfile:true}});
 const specialty=await prisma.medicalSpecialty.findUnique({where:{code:'GENMED'}});
 assert.ok(owner?.patientProfile && owner.role==='PATIENT' && specialty?.active);
 assert.equal(await prisma.user.count({where:{email:doctorEmail}}),0);
 assert.equal(await prisma.appointment.count({where:{idempotencyKey:appointmentKey}}),0);
 let id;
 await prisma.$transaction(async tx=>{
  const user=await tx.user.create({data:{
   email:doctorEmail,passwordHash:hashPassword(env.CAREPOINT_PILOT_FIXTURE_PASSWORD),
   role:'DOCTOR',
  }});
  const provider=await tx.provider.create({data:{
   userId:user.id,class:'DOCTOR',status:'ACTIVE',
   displayName:'Synthetic UAT Followup Doctor',
   legalName:'Synthetic UAT Followup Doctor'
  }});
  const profile=await tx.doctorProfile.create({data:{
   providerId:provider.id,licenseNumber:'SYN-UAT-FOLLOWUP-20261013',licenseIssuer:'SYNTHETIC'
  }});
  await tx.doctorSpecialty.create({data:{doctorId:profile.id,specialtyId:specialty.id,primary:true}});
  await tx.providerCredential.create({data:{
   providerId:provider.id,type:'medical-license',status:'VERIFIED',
   issuer:'SYNTHETIC',number:'SYN-UAT-FOLLOWUP-MED-20261013',
   validFrom:new Date('2026-01-01T00:00:00Z'),
   validUntil:new Date('2030-12-31T23:59:59Z')
  }});
  const service=await tx.service.create({data:{
   providerId:provider.id,name:'Synthetic Historical Followup Clinic Consultation',
   currency:'USD'
  }});
  await tx.serviceModality.create({data:{
   serviceId:service.id,modality:'CLINIC',durationMinutes:30,priceMinor:0
  }});
  const now=new Date();
  const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-7,10,0,0));
  const end=new Date(start.getTime()+30*60000);
  const appt=await tx.appointment.create({data:{
   patientId:owner.patientProfile.id,providerId:provider.id,
   serviceId:service.id,modality:'CLINIC',status:'COMPLETED',
   startsAt:start,endsAt:end,idempotencyKey:appointmentKey
  }});
  id=appt.id;
 });
 assert.ok(id);
 pass('CLONE_ONLY_SYNTHETIC_COMPLETED_ENCOUNTER',201);
 return id;
}
async function main(){
 const h=await call('/health/ready');
 assert.equal(h.status,200);
 assert.equal(h.body.release?.sha,expected);
 assert.equal(h.body.dependencies?.postgres,true);
 assert.equal(h.body.dependencies?.redis,true);
 pass('PRIVATE_EXACT_API_READY',200);
 const appointmentId=await createSyntheticHistoricalEncounter();
 const [patient,other]=await Promise.all([loginPatient(targetEmail),loginPatient(otherEmail)]);
 pass('TWO_DIFFERENT_SYNTHETIC_PATIENT_SESSIONS',201);
 const patientPath='/patient/encounters/'+appointmentId+'/follow-up';
 const missing=await call(patientPath,{token:patient});
 assert.equal(missing.status,404);
 pass('PATIENT_CANNOT_READ_UNRELEASED_FOLLOWUP',missing.status);
 const login=await call('/iam/login',{method:'POST',body:{
  email:doctorEmail,password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD
 }});
 assert.equal(login.status,201);
 assert.ok(login.body.challengeId && !login.body.accessToken);
 pass('DOCTOR_MFA_REQUIRED',login.status);
 const enrollment=await call('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId:login.body.challengeId}});
 assert.equal(enrollment.status,201);
 assert.match(enrollment.body.secret??'',/^[A-Z2-7]{16,}$/);
 const verified=await call('/iam/mfa/verify',{method:'POST',body:{
  challengeId:login.body.challengeId,code:totpCode(enrollment.body.secret),
 }});
 assert.equal(verified.status,201);
 assert.ok(verified.body.accessToken);
 assert.match(verified.body.sessionId??'',/^sesmfa_/);
 pass('DOCTOR_ASSURED_MFA_LOGIN',verified.status);
 const token=verified.body.accessToken;
 const path='/provider/encounters/'+appointmentId+'/follow-up';
 const draft=await call(path,{method:'POST',token,body:{
  release:false,followUp:{
   recommendedAfterDays:14,modality:'CLINIC',reasonCode:'UAT_ONLY',
   instructions:'Synthetic test-only follow-up; not real clinical advice.',careTaskIds:[]
  }
 }});
 assert.equal(draft.status,201);
 assert.equal(draft.body.version,1);
 assert.equal(draft.body.status,'DRAFT');
 pass('DOCTOR_CREATES_ENCRYPTED_FOLLOWUP_DRAFT',draft.status);
 const stillHidden=await call(patientPath,{token:patient});
 assert.equal(stillHidden.status,404);
 pass('PATIENT_STILL_CANNOT_READ_DRAFT',stillHidden.status);
 const released=await call(path,{method:'POST',token,body:{
  release:true,expectedVersion:1,reasonCode:'UAT_RELEASE',
  followUp:{
   recommendedAfterDays:10,modality:'CLINIC',reasonCode:'UAT_REVIEW',
   instructions:'Synthetic appointment reminder only; not medical advice.',careTaskIds:[]
  }
 }});
 assert.equal(released.status,201);
 assert.equal(released.body.version,2);
 assert.equal(released.body.status,'RELEASED');
 pass('DOCTOR_RELEASES_VERSION_TWO',released.status);
 const patientRead=await call(patientPath,{token:patient});
 assert.equal(patientRead.status,200);
 assert.equal(patientRead.body.status,'RELEASED');
 assert.equal(patientRead.body.version,2);
 pass('CORRECT_PATIENT_SEES_RELEASED_FOLLOWUP',patientRead.status);
 const otherDenied=await call(patientPath,{token:other});
 assert.ok([403,404].includes(otherDenied.status));
 pass('WRONG_PATIENT_CANNOT_READ_RELEASED_FOLLOWUP',otherDenied.status);
 const stale=await call(path,{method:'POST',token,body:{
  expectedVersion:1,release:true,reasonCode:'UAT_STALE_VERSION',
  followUp:{recommendedAfterDays:3,modality:'CLINIC',reasonCode:'UAT_STALE',careTaskIds:[]}
 }});
 assert.equal(stale.status,409);
 pass('STALE_FOLLOWUP_REVISION_REJECTED',stale.status);
 const final=await prisma.encounterFollowUp.findUnique({
  where:{appointmentId}
 });
 assert.ok(final);
 assert.equal(final.version,2);
 assert.equal(final.status,'RELEASED');
 const revisions=await prisma.encounterFollowUpRevision.findMany({
  where:{followUpId:final.id},orderBy:{version:'asc'}
 });
 assert.deepEqual(revisions.map(revision=>revision.version),[1,2]);
 assert.equal(final.algorithm,'AES-256-GCM');
 assert.ok(final.ciphertext&&!final.ciphertext.includes('Synthetic'));
 pass('ENCRYPTED_TWO_VERSION_FOLLOWUP_PERSISTED',200);
 console.log('RESULT PRIVATE_FOLLOWUP_CLINICAL_E2E '+tests+'/'+tests+' PASS');
}
main().catch(e=>{
 console.error('FAIL PRIVATE_FOLLOWUP_CLINICAL_E2E:',String(e.message).slice(0,170));
 process.exitCode=1;
}).finally(()=>prisma.$disconnect());
