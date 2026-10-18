'use strict';
const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
process.env.NODE_ENV='test';
process.env.SIEM_EXPORT_ENABLED='false';
process.env.PROVISIONAL_BOOKING_EXPIRY_ENABLED='true';
process.env.PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES='10';
process.env.PROVISIONAL_BOOKING_EXPIRY_POLL_MS='60000';
process.env.PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE='20';
const {ProvisionalBookingExpiryService}=require('../dist/modules/scheduling/provisional-booking-expiry.service.js');
const {DatabaseAuditService}=require('../dist/infrastructure/audit/audit.service.js');
const db=new PrismaClient();
(async()=>{
 const candidates=await db.appointment.findMany({where:{status:'REQUESTED'},take:15});
 let selected;
 for(const a of candidates){
  const invoice=await db.invoice.findUnique({where:{appointmentId:a.id}});
  const payment=invoice&&await db.paymentIntent.findFirst({where:{invoiceId:invoice.id,status:'FAILED'}});
  if(invoice && payment && invoice.status==='OPEN' && invoice.insurerResponsibilityMinor===0){selected={a,invoice};break;}
 }
 assert(selected,'Expected provisional payment-rejected shadow fixture');
 const oldHead=await db.auditIntegrityHead.findUniqueOrThrow({where:{id:'default'}});
 const oldCount=await db.auditEvent.count({where:{action:'APPOINTMENT_PAYMENT_WINDOW_EXPIRED',objectId:selected.a.id}});
 assert.equal(oldCount,0);
 const audit=new DatabaseAuditService(db,{enqueueInTransaction(){throw Error('UNEXPECTED_SIEM')}},{wake(){}});
 const expiry=new ProvisionalBookingExpiryService(db,audit);
 const when=new Date(Math.max(Date.now(),selected.a.createdAt.getTime()+30*60000));
 assert.equal(await expiry.expireOne(selected.a.id,when),true);
 const event=await db.auditEvent.findFirstOrThrow({where:{action:'APPOINTMENT_PAYMENT_WINDOW_EXPIRED',objectId:selected.a.id}});
 const integrity=await db.auditIntegrityRecord.findUniqueOrThrow({where:{auditEventId:event.id}});
 const head=await db.auditIntegrityHead.findUniqueOrThrow({where:{id:'default'}});
 assert.equal(integrity.previousHash,oldHead.lastEventHash);
 assert.equal(integrity.eventHash,head.lastEventHash);
 assert.equal(head.lastAuditEventId,event.id);
 assert.equal(await expiry.expireOne(selected.a.id,when),false,'Repeated expiry must not emit duplicate audit');
 assert.equal(await db.auditEvent.count({where:{action:'APPOINTMENT_PAYMENT_WINDOW_EXPIRED',objectId:selected.a.id}}),1);
 const appointment=await db.appointment.findUniqueOrThrow({where:{id:selected.a.id}});
 assert.equal(appointment.status,'CANCELLED');
 console.log(JSON.stringify({shadowAuditIntegrity:'PASS',auditEventPersisted:true,integrityRecordLinked:true,headChainValid:true,exactlyOneEvent:true,appointmentCancelled:true,realAuditService:true}));
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>db.$disconnect());
