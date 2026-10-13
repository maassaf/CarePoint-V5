const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {ClinicalEnvelopeService}=require('./dist/modules/clinical/clinical-envelope.service.js');
const env=process.env;
assert.equal(new URL(env.DATABASE_URL||'postgresql://x:x@localhost/denied').pathname.slice(1),
 'carepoint_v4_uat_20261012');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PRIVATE_PILOT_DATA_MODE,'synthetic-only');
assert.equal(env.CLINICAL_KEY_PROVIDER,'local');
const prisma=new PrismaClient();
(async()=>{
 const appointment=await prisma.appointment.findFirst({
  where:{idempotencyKey:'uat-followup-historical-20261013'},
  select:{id:true,patientId:true,providerId:true,status:true}
 });
 assert.ok(appointment);
 assert.equal(appointment.status,'COMPLETED');
 const row=await prisma.encounterFollowUp.findUnique({where:{appointmentId:appointment.id}});
 assert.ok(row);
 assert.equal(row.version,2);
 assert.equal(row.status,'RELEASED');
 assert.ok(row.releasedAt instanceof Date);
 assert.equal(row.algorithm,'AES-256-GCM');
 assert.ok(row.ciphertext&&!row.ciphertext.includes('Synthetic'));
 const revisions=await prisma.encounterFollowUpRevision.findMany({
  where:{followUpId:row.id},orderBy:{version:'asc'}
 });
 assert.deepEqual(revisions.map(r=>r.version),[1,2]);
 const crypto=new ClinicalEnvelopeService();
 const unwrap=record=>({
  version:1,algorithm:record.algorithm,keyId:record.keyId,
  wrappedKey:record.wrappedKey,iv:record.iv,ciphertext:record.ciphertext
 });
 const payload=await crypto.decryptRecord(unwrap(row));
 assert.equal(payload.reasonCode,'UAT_REVIEW');
 assert.equal(payload.recommendedAfterDays,10);
 for(const item of revisions){
  assert.equal(item.algorithm,'AES-256-GCM');
  assert.ok(item.ciphertext&&!item.ciphertext.includes('Synthetic'));
  const value=await crypto.decryptRecord(unwrap(item));
  assert.match(value.instructions??'',/Synthetic/);
  assert.ok(item.authorActorId);
 }
 const audit=await prisma.auditEvent.findMany({
  where:{objectType:'ENCOUNTER_FOLLOW_UP',objectId:row.id},
  select:{action:true}
 });
 assert.deepEqual(audit.map(a=>a.action).sort(),
 ['ENCOUNTER_FOLLOW_UP_CREATED','ENCOUNTER_FOLLOW_UP_REVISED']);
 console.log('PASS FOLLOWUP_RELEASED_V2_AND_HISTORICAL_ENCOUNTER');
 console.log('PASS TWO_ENCRYPTED_REVISIONS_WITH_AUTHORS');
 console.log('PASS REAL_DECRYPTION_USING_UAT_LOCAL_KEYS');
 console.log('PASS FOLLOWUP_TWO_AUDITED_TRANSITIONS');
 console.log('RESULT FOLLOWUP_STORAGE_UAT 4/4 PASS');
})().catch(e=>{
 console.error('FAIL FOLLOWUP_STORAGE_UAT:',String(e.message).slice(0,160));
 process.exitCode=1;
}).finally(()=>prisma.$disconnect());
