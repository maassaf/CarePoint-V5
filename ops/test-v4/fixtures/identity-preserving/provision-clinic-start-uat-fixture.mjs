import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '@carepoint/identity';

const e=process.env;
assert.equal(new URL(e.DATABASE_URL??'postgresql://x:x@localhost/denied').pathname.slice(1),
 'carepoint_v4_uat_20261012');
assert.equal(e.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(e.CAREPOINT_PILOT_FIXTURES_CONFIRM,'CREATE_SYNTHETIC_PRIVATE_PILOT_FIXTURES');
assert.equal(e.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(e.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
const email='pilot.doctor.clinicstart@uat.carepoint.test';
const patientEmail='pilot.patient.b@uat.carepoint.test';
const paidKey='uat-clinic-start-zero-paid-20261013';
const unpaidKey='uat-clinic-start-unpaid-20261013';
const db=new PrismaClient();

async function createSlot(tx,patientId){
 const now=new Date();
 for(let day=22;day<110;day++){
  for(const hour of [9,11,14,16]){
   const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+day,hour,15,0));
   const end=new Date(start.getTime()+30*60000);
   const overlap=await tx.appointment.findFirst({where:{
    patientId,startsAt:{lt:end},endsAt:{gt:start},status:{notIn:['CANCELLED','NO_SHOW']}
   },select:{id:true}});
   if(!overlap)return{startsAt:start,endsAt:end};
  }
 }
 throw new Error('No future synthetic patient appointment slots');
}

(async()=>{
 const patient=await db.user.findUnique({where:{email:patientEmail},include:{patientProfile:true}});
 const specialty=await db.medicalSpecialty.findUnique({where:{code:'GENMED'}});
 assert.ok(patient?.role==='PATIENT' && patient.patientProfile && specialty?.active);
 assert.equal(await db.user.count({where:{email}}),0,'Refuse to regenerate enrolled test doctor');
 for(const key of [paidKey,unpaidKey]){
  assert.equal(await db.appointment.count({where:{idempotencyKey:key}}),0,'Refuse duplicate synthetic test visit');
 }
 await db.$transaction(async tx=>{
  const user=await tx.user.create({data:{
   email,role:'DOCTOR',passwordHash:hashPassword(e.CAREPOINT_PILOT_FIXTURE_PASSWORD),
  }});
  const provider=await tx.provider.create({data:{
   userId:user.id,class:'DOCTOR',displayName:'Synthetic UAT Clinic Start Doctor',
   legalName:'Synthetic UAT Clinic Start Doctor',status:'ACTIVE',
  }});
  const profile=await tx.doctorProfile.create({data:{
   providerId:provider.id,licenseNumber:'SYN-CLINICSTART-UAT-20261013',licenseIssuer:'SYNTHETIC',
  }});
  await tx.doctorSpecialty.create({data:{
   doctorId:profile.id,specialtyId:specialty.id,primary:true,
  }});
  await tx.providerCredential.create({data:{
   providerId:provider.id,type:'medical-license',issuer:'SYNTHETIC',
   number:'SYN-CLINICSTART-UAT-MED-20261013',
   validFrom:new Date('2026-01-01T00:00:00Z'),
   validUntil:new Date('2030-12-31T23:59:59Z'),status:'VERIFIED',
  }});
  const service=await tx.service.create({data:{
   providerId:provider.id,name:'Synthetic Clinic Start UAT Visit',
   description:'TEST ONLY - no real health care',currency:'USD',
  }});
  const modality=await tx.serviceModality.create({data:{
   serviceId:service.id,modality:'CLINIC',durationMinutes:30,priceMinor:0,
  }});
  for(const [key,amount,isPaid] of [
   [paidKey,0,true],[unpaidKey,2500,false],
  ]){
   // Existing PostgreSQL appointment trigger atomically creates the unique
   // pricing snapshot and invoice; never duplicate these writes manually.
   await tx.serviceModality.update({where:{id:modality.id},data:{priceMinor:amount}});
   const slot=await createSlot(tx,patient.patientProfile.id);
   const appointment=await tx.appointment.create({data:{
    patientId:patient.patientProfile.id,providerId:provider.id,
    serviceId:service.id,modality:'CLINIC',status:'CONFIRMED',
    idempotencyKey:key,...slot,
   }});
   const snapshot=await tx.pricingSnapshot.findUnique({where:{appointmentId:appointment.id}});
   const invoice=await tx.invoice.findUnique({where:{appointmentId:appointment.id}});
   assert.equal(snapshot?.totalMinor,amount);
   assert.equal(invoice?.totalMinor,amount);
   assert.equal(invoice?.balanceDueMinor,amount);
   assert.equal(invoice?.status,isPaid?'PAID':'OPEN');
  }
 });
 console.log('PASS ISOLATED_CLINIC_SYNTHETIC_DOCTOR_WITH_VERIFIED_LICENSE');
 console.log('PASS CLINIC_ZERO_PRICE_PAID_FIXTURE_WITH_MATCHED_SNAPSHOT');
 console.log('PASS CLINIC_POSITIVE_AMOUNT_UNPAID_FIXTURE_WITH_MATCHED_SNAPSHOT');
 console.log('NO_IDENTITIES_TOKENS_OR_SECRET_VALUES_EMITTED');
})().catch(err=>{console.error('FAIL CLINIC_FIXTURE',String(err.message).slice(0,170));process.exitCode=1})
 .finally(()=>db.$disconnect());
