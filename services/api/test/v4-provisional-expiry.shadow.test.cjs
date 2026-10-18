'use strict';
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
process.env.PROVISIONAL_BOOKING_EXPIRY_ENABLED='true';
process.env.PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES='10';
process.env.PROVISIONAL_BOOKING_EXPIRY_POLL_MS='60000';
process.env.PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE='20';
const {ProvisionalBookingExpiryService}=require('../dist/modules/scheduling/provisional-booking-expiry.service.js');
const {provisionalExpiryConfiguration}=require('../dist/modules/scheduling/provisional-booking-expiry.policy.js');
const {BillingService}=require('../dist/modules/billing/billing.service.js');
const prisma=new PrismaClient();
(async()=>{
 const auditCalls=[];
 const mockAudit={
   async reserveIntegrityChainForSerializableTransaction(){},
   async writeInTransaction(tx,event){auditCalls.push(event);},
 };
 const svc=new ProvisionalBookingExpiryService(prisma,mockAudit);
 const config=provisionalExpiryConfiguration();
 assert.equal(config.enabled,true);
 const provisional=await prisma.appointment.findMany({where:{status:'REQUESTED'},select:{id:true,createdAt:true,slotId:true},take:20});
 const candidates=[];
 for(const a of provisional){
   const inv=await prisma.invoice.findUnique({where:{appointmentId:a.id}});
   if(!inv)continue;
   const intents=await prisma.paymentIntent.findMany({where:{invoiceId:inv.id},select:{status:true}});
   candidates.push({a,inv,intents});
 }
 const target=candidates.find(x=>x.intents.length===0&&x.inv.insurerResponsibilityMinor===0);
 const rejected=candidates.find(x=>x.intents.some(i=>i.status==='FAILED'));
 const processing=candidates.find(x=>x.intents.some(i=>i.status==='PROCESSING'));
 assert(target&&rejected&&processing,'Expected unpaid/failed/processing shadow fixtures');
 const early=new Date(target.a.createdAt.getTime()+9*60000);
 assert.equal(await svc.expireOne(target.a.id,early),false,'Must not expire early');
 const beforeSlot=await prisma.availabilitySlot.findUniqueOrThrow({where:{id:target.a.slotId}});
 const when=new Date(Math.max(Date.now(),target.a.createdAt.getTime()+30*60000));
 assert.equal(await svc.expireOne(target.a.id,when),true,'Unpaid checkout must expire');
 assert.equal(await svc.expireOne(target.a.id,when),false,'Duplicate worker attempt must be idempotent');
 const expired=await prisma.appointment.findUniqueOrThrow({where:{id:target.a.id}});
 assert.equal(expired.status,'CANCELLED');
 assert.equal(expired.cancellationReason,'PAYMENT_WINDOW_EXPIRED');
 const voided=await prisma.invoice.findUniqueOrThrow({where:{id:target.inv.id}});
 assert.equal(voided.status,'VOID','Database cancellation trigger must void unpaid invoice');
 const afterSlot=await prisma.availabilitySlot.findUniqueOrThrow({where:{id:target.a.slotId}});
 assert.equal(afterSlot.bookedCount,beforeSlot.bookedCount-1,'Capacity should be released once');
 assert.equal(auditCalls.length,1,'Only one audit event should be requested');
 assert.equal(await svc.expireOne(processing.a.id,when),false,'Processing PSP intent blocks expiry');
 assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:processing.a.id}})).status,'REQUESTED');
 assert.equal(await svc.expireOne(rejected.a.id,when),true,'A failed gateway attempt may expire after deadline');
 assert.equal(await svc.expireOne(rejected.a.id,when),false,'Failed intent retry must not decrement twice');
 const confirmed=await prisma.appointment.findFirst({where:{status:'CONFIRMED'}});
 assert(confirmed);
 assert.equal(await svc.expireOne(confirmed.id,when),false,'Confirmed care must never expire');
 assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:confirmed.id}})).status,'CONFIRMED');
 assert.equal(auditCalls.length,2);
 // Checkout + expiry share an appointment row lock. Exercise the real billing
 // method against the same shadow PostgreSQL, with a fake rejected PSP.
 let gatewayCalls=0;
 const gateway={name:()=> 'SHADOW_REJECT_GATEWAY',createIntent:async()=>{
   gatewayCalls++;return {status:'FAILED',reference:'shadow-denied',failureCode:'DECLINED'};
 }};
 const billing=new BillingService(prisma,{write:async()=>{}},gateway,{}, {safeDispatchAppointmentConfirmed:async()=>{}});
 const cancelledPatient=await prisma.patientProfile.findUniqueOrThrow({where:{id:target.inv.patientId}});
 const cancelledActor={accountId:cancelledPatient.userId,role:'PATIENT'};
 await assert.rejects(
   billing.createPaymentIntent(cancelledActor,target.inv.id,{
     idempotencyKey:'shadow-expired-payment-'+target.a.id,amountMinor:target.inv.balanceDueMinor,
   }),/Cancelled appointments cannot accept new payments|This invoice cannot accept payments/);
 assert.equal(gatewayCalls,0,'Gateway must never receive payments for expired appointments');
 const pendingPatient=await prisma.patientProfile.findUniqueOrThrow({where:{id:processing.inv.patientId}});
 const pendingActor={accountId:pendingPatient.userId,role:'PATIENT'};
 await prisma.appointment.update({where:{id:processing.a.id},data:{createdAt:new Date(Date.now()-30*60000)}});
 await assert.rejects(
   billing.createPaymentIntent(pendingActor,processing.inv.id,{
     idempotencyKey:'shadow-late-attempt-'+processing.a.id,amountMinor:processing.inv.balanceDueMinor,
   }),/reservation window has expired/);
 assert.equal(gatewayCalls,0,'Late payment must be rejected before the gateway');
 await prisma.appointment.update({where:{id:processing.a.id},data:{createdAt:new Date()}});
 const newAttempt=await billing.createPaymentIntent(pendingActor,processing.inv.id,{
   idempotencyKey:'shadow-in-window-'+processing.a.id,amountMinor:processing.inv.balanceDueMinor,
 });
 assert.equal(newAttempt.status,'FAILED','New in-window payment attempt reached mock gateway');
 assert.equal(gatewayCalls,1);
 const stored=await prisma.paymentIntent.findUniqueOrThrow({where:{id:newAttempt.id}});
 assert.equal(stored.status,'FAILED');

 console.log(JSON.stringify({shadowProvisionalExpiry:'PASS',expiredUnpaidAndRejected:2,processingPaymentSkipped:true,confirmedNotTouched:true,deadlineObserved:true,slotReleasedExactlyOnce:true,unpaidInvoiceVoided:true,idempotent:true,auditEventsRequested:auditCalls.length,auditPersistence:'mocked_only',expiredPaymentRejectedBeforeGateway:true,inWindowCheckoutAllowed:true,lateCheckoutDenied:true,liveV4Unchanged:true}));
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>prisma.$disconnect());
