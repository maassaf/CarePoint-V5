'use strict';
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
process.env.PROVISIONAL_BOOKING_EXPIRY_ENABLED='true';
process.env.PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES='10';
process.env.PROVISIONAL_BOOKING_EXPIRY_POLL_MS='60000';
process.env.PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE='20';
const {ProvisionalBookingExpiryService}=require('../dist/modules/scheduling/provisional-booking-expiry.service.js');
const db=new PrismaClient();
const audit={async reserveIntegrityChainForSerializableTransaction(){},async writeInTransaction(){throw Error('AUDIT_SHOULD_NOT_RUN_FOR_PROCESSING_PAYMENT')}};
(async()=>{
 const slotCandidate=await db.appointment.findMany({where:{status:'REQUESTED'},take:10});
 const candidates=[];
 for(const appt of slotCandidate) {
   const invoice=await db.invoice.findUnique({where:{appointmentId:appt.id}});
   if(invoice) candidates.push({appt,invoice,intentCount:await db.paymentIntent.count({where:{invoiceId:invoice.id}})});
 }
 const target=candidates.find(x=>x.invoice.status==='OPEN'&&x.invoice.insurerResponsibilityMinor===0&&x.intentCount===0);
 assert(target,'Need an unpaid provisional appointment in shadow');
 const {appt,invoice}=target;
 assert.equal(await db.paymentIntent.count({where:{invoiceId:invoice.id}}),0,'Race fixture must have no prior PSP intents');
 const now=new Date(appt.createdAt.getTime()+40*60000);
 const before=await db.availabilitySlot.findUniqueOrThrow({where:{id:appt.slotId}});
 let acquired,release;
 const lockReady=new Promise(resolve=>acquired=resolve);
 const unlock=new Promise(resolve=>release=resolve);
 const checkout=db.$transaction(async tx=>{
   await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id=${appt.id} FOR UPDATE`;
   acquired();
   await unlock;
   // Real checkout changes the provisional appointment row and persists the
   // PROCESSING payment intent in the same transaction.
   const touched=await tx.appointment.updateMany({
     where:{id:appt.id,status:'REQUESTED'},data:{updatedAt:new Date()},
   });
   assert.equal(touched.count,1);
   return tx.paymentIntent.create({data:{
     invoiceId:invoice.id,patientId:invoice.patientId,providerId:invoice.providerId,
     amountMinor:invoice.balanceDueMinor,currency:invoice.currency,gateway:'UAT_SHADOW_RACE',
     idempotencyKey:'shadow-expiry-race-'+appt.id,status:'PROCESSING',
   }});
 },{timeout:20000});
 await lockReady;
 const expirySvc=new ProvisionalBookingExpiryService(db,audit);
 const expire=expirySvc.expireOne(appt.id,now);
 await new Promise(resolve=>setTimeout(resolve,50));
 release();
 const [intent,didExpire]=await Promise.all([checkout,expire]);
 assert.equal(intent.status,'PROCESSING');
 assert.equal(didExpire,false,'Concurrent in-progress checkout must block expiry');
 assert.equal((await db.appointment.findUniqueOrThrow({where:{id:appt.id}})).status,'REQUESTED');
 const after=await db.availabilitySlot.findUniqueOrThrow({where:{id:appt.slotId}});
 assert.equal(after.bookedCount,before.bookedCount,'Capacity must remain held during checkout');
 assert.equal(await expirySvc.expireOne(appt.id,now),false,'Repeated worker attempt must remain blocked');
 console.log(JSON.stringify({shadowConcurrency:'PASS',pspIntentProcessing:true,expirySkipped:true,appointmentRequested:true,capacityUnchanged:true,retrySkipped:true,workflowsSerialized:true}));
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>db.$disconnect());
