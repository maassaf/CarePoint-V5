import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '@carepoint/identity';

const env=process.env;
const dbName=new URL(env.DATABASE_URL??'postgresql://unknown:unknown@localhost/denied').pathname.slice(1);
assert.equal(dbName,'carepoint_v4_uat_20261012','Refuse non-working clone');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PILOT_FIXTURES_CONFIRM,'CREATE_SYNTHETIC_PRIVATE_PILOT_FIXTURES');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
const doctorEmail='pilot.doctor.clinical@uat.carepoint.test';
const patientEmail='pilot.patient.b@uat.carepoint.test';
const key='uat-signed-orders-20261013-clinic';
const prisma=new PrismaClient();

async function main(){
 const patient=await prisma.user.findUnique({where:{email:patientEmail},include:{patientProfile:true}});
 const specialty=await prisma.medicalSpecialty.findUnique({where:{code:'GENMED'}});
 assert.equal(patient?.role,'PATIENT');
 assert.ok(patient.patientProfile && specialty?.active);
 if(await prisma.user.findUnique({where:{email:doctorEmail}})){
   throw Error('Clinical pilot doctor already provisioned; refusing silent overwrite');
 }
 await prisma.$transaction(async tx=>{
   const doctor=await tx.user.create({data:{
     email:doctorEmail,passwordHash:hashPassword(env.CAREPOINT_PILOT_FIXTURE_PASSWORD),role:'DOCTOR',
   }});
   const provider=await tx.provider.create({data:{
     userId:doctor.id,class:'DOCTOR',
     displayName:'Synthetic UAT Clinical Prescriber',
     legalName:'Synthetic UAT Clinical Prescriber',
     status:'ACTIVE'
   }});
   const profile=await tx.doctorProfile.create({data:{
     providerId:provider.id,licenseNumber:'SYN-CLINICAL-UAT-20261013',licenseIssuer:'SYNTHETIC'
   }});
   await tx.doctorSpecialty.create({data:{
     doctorId:profile.id,specialtyId:specialty.id,primary:true
   }});
   await tx.providerCredential.create({data:{
     providerId:provider.id,type:'medical-license',issuer:'SYNTHETIC',
     number:'SYN-CLINICAL-UAT-MED-20261013',
     validFrom:new Date('2026-01-01T00:00:00Z'),
     validUntil:new Date('2030-12-31T23:59:59Z'),status:'VERIFIED'
   }});
   const service=await tx.service.create({data:{
     providerId:provider.id,name:'Synthetic UAT Orders Consultation',
     description:'Synthetic validation only; never real care',
     currency:'USD'
   }});
   await tx.serviceModality.create({data:{
     serviceId:service.id,modality:'CLINIC',durationMinutes:30,priceMinor:0
   }});
   const now=new Date();
   const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+21,8,30,0));
   const end=new Date(start.getTime()+30*60000);
   await tx.appointment.create({data:{
     patientId:patient.patientProfile.id,providerId:provider.id,serviceId:service.id,
     modality:'CLINIC',status:'CONFIRMED',idempotencyKey:key,
     startsAt:start,endsAt:end
   }});
 });
 const appt=await prisma.appointment.findFirst({where:{idempotencyKey:key},select:{id:true}});
 assert.ok(appt);
 console.log('PASS ISOLATED_NEW_SYNTHETIC_DOCTOR_WITH_VALID_LICENSE');
 console.log('PASS ISOLATED_ASSIGNED_CONFIRMED_CLINIC_APPOINTMENT');
 console.log('NO_SECRET_OR_USER_IDS_EMITTED');
}
main().catch(e=>{console.error('FAIL PRIVATE_CLINICAL_FIXTURE',e.message);process.exitCode=1})
 .finally(()=>prisma.$disconnect());
