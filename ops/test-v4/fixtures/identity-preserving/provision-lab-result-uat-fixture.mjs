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
const doctorEmail='pilot.doctor.labreview@uat.carepoint.test';
const patientEmail='pilot.patient.b@uat.carepoint.test';
const key='uat-lab-lifecycle-20261013';
const prisma=new PrismaClient();

async function main(){
 const patient=await prisma.user.findUnique({where:{email:patientEmail},include:{patientProfile:true}});
 const specialty=await prisma.medicalSpecialty.findUnique({where:{code:'GENMED'}});
 assert.equal(patient?.role,'PATIENT');
 assert.ok(patient.patientProfile && specialty?.active);
 if(await prisma.user.findUnique({where:{email:doctorEmail}})){
   throw Error('Lab reviewer pilot doctor already provisioned; refusing silent overwrite');
 }
 await prisma.$transaction(async tx=>{
   const doctor=await tx.user.create({data:{
     email:doctorEmail,passwordHash:hashPassword(env.CAREPOINT_PILOT_FIXTURE_PASSWORD),role:'DOCTOR',
   }});
   const provider=await tx.provider.create({data:{
     userId:doctor.id,class:'DOCTOR',
     displayName:'Synthetic UAT Lab Reviewer',
     legalName:'Synthetic UAT Lab Reviewer',
     status:'ACTIVE'
   }});
   const profile=await tx.doctorProfile.create({data:{
     providerId:provider.id,licenseNumber:'SYN-LABREVIEW-UAT-20261013',licenseIssuer:'SYNTHETIC'
   }});
   await tx.doctorSpecialty.create({data:{
     doctorId:profile.id,specialtyId:specialty.id,primary:true
   }});
   await tx.providerCredential.create({data:{
     providerId:provider.id,type:'medical-license',issuer:'SYNTHETIC',
     number:'SYN-LABREVIEW-UAT-MED-20261013',
     validFrom:new Date('2026-01-01T00:00:00Z'),
     validUntil:new Date('2030-12-31T23:59:59Z'),status:'VERIFIED'
   }});
   const service=await tx.service.create({data:{
     providerId:provider.id,name:'Synthetic UAT Lab Result Consultation',
     description:'Synthetic validation only; never real care',
     currency:'USD'
   }});
   await tx.serviceModality.create({data:{
     serviceId:service.id,modality:'CLINIC',durationMinutes:30,priceMinor:0
   }});
   const now=new Date();
   let start,end;
   for(let day=22;day<=82 && !start;day++){
     for(const hour of [9,11,14,16]){
       const candidate=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()+day,hour,15,0));
       const candidateEnd=new Date(candidate.getTime()+30*60000);
       const collision=await tx.appointment.findFirst({where:{
         patientId:patient.patientProfile.id,
         startsAt:{lt:candidateEnd},endsAt:{gt:candidate},
         status:{notIn:['CANCELLED','NO_SHOW']}
       },select:{id:true}});
       if(!collision){start=candidate;end=candidateEnd;break;}
     }
   }
   if(!start || !end)throw Error('No free synthetic patient slot found');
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
