'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {PrismaClient}=require('@prisma/client');
const {NotificationsService}=require('../dist/modules/communications/notifications.service.js');
const {NotificationOutboxStoreService}=require('../dist/modules/communications/notification-outbox-store.service.js');
const db=new PrismaClient();
(async()=>{
 const orphan=await db.$queryRaw`
   SELECT n.id, n."accountId", n."entityId"
   FROM "NotificationEvent" n
   WHERE n."entityType"='APPOINTMENT'
     AND NOT EXISTS (SELECT 1 FROM "Appointment" a WHERE a.id=n."entityId")
   LIMIT 1
 `;
 assert(orphan.length===1,'Shadow database must have historical orphan appointment events');
 const svc=new NotificationsService(db,{}, {wake(){}});
 const missing=await svc.list({accountId:orphan[0].accountId});
 assert(!missing.some(n=>n.id===orphan[0].id),'Old appointment event appeared in the live inbox');
 await assert.rejects(svc.markRead({accountId:orphan[0].accountId},orphan[0].id),/Notification not found/);
 const store=new NotificationOutboxStoreService(db);
 const blocked=await store.routingContext({
   notification: { accountId:orphan[0].accountId,
     entityType:'APPOINTMENT',entityId:orphan[0].entityId,
     safeBodyKey:'notification.appointment.confirmed.body',dedupeKey:'shadow-orphan-test' },
   channel:'IN_APP',
 });
 assert.equal(blocked.enabled,false,'Orphan event could be re-delivered');
 const nonappt=await db.notificationEvent.findFirst({where:{entityType:{not:'APPOINTMENT'}},select:{id:true,accountId:true}});
 assert(nonappt,'Expected unrelated synthetic notification');
 assert((await svc.list({accountId:nonappt.accountId})).some(n=>n.id===nonappt.id),
   'Existing nonappointment notifications must remain visible');
 const appt=await db.appointment.findFirst({select:{id:true,patientId:true}});
 assert(appt,'Expected fresh synthetic appointment');
 const patient=await db.patientProfile.findUniqueOrThrow({where:{id:appt.patientId},select:{userId:true}});
 const userId=patient.userId,stamp=randomUUID().slice(0,8);
 let rollback=false;
 try{
   await db.$transaction(async(tx)=>{
     const current=await tx.notificationEvent.create({data:{
       accountId:userId,dedupeKey:'uat-visible-'+stamp,
       entityType:'APPOINTMENT',entityId:appt.id,
       type:'APPOINTMENT_UPDATE',safeTitleKey:'notification.appointment.confirmed.title',
       safeBodyKey:'notification.appointment.confirmed.body',
       createdAt:new Date(Date.now()-3600000),
     }});
     const stale=Array.from({length:205},(_,i)=>({
       id:randomUUID(),accountId:userId,dedupeKey:'uat-old-'+stamp+'-'+i,
       entityType:'APPOINTMENT',entityId:'orphan-'+stamp+'-'+i,
       type:'APPOINTMENT_UPDATE',safeTitleKey:'notification.appointment.confirmed.title',
       safeBodyKey:'notification.appointment.confirmed.body',
       createdAt:new Date(Date.now()+i*100),
     }));
     await tx.notificationEvent.createMany({data:stale});
     const scoped=new NotificationsService(tx,{}, {wake(){}});
     const list=await scoped.list({accountId:userId});
     assert(list.some(n=>n.id===current.id),'Active appointment must appear despite >200 newer stale items');
     assert(list.every(n=>!stale.some(x=>x.id===n.id)),'Stale items leaked into paginated inbox');
     const marked=await scoped.markRead({accountId:userId},current.id);
     assert.equal(marked.id,current.id);
     assert(marked.readAt,'Active appointment must be markable as read');
     const wrong=await scoped.list({accountId:orphan[0].accountId});
     assert(!wrong.some(n=>n.id===current.id),'Cross-account appointment event leaked');
     throw Error('ROLLBACK_SUCCESS');
   },{timeout:30000});
 }catch(e){if(e.message==='ROLLBACK_SUCCESS')rollback=true;else throw e}
 assert(rollback,'DB rollback must complete after assertions');
 const orphanAfter=await db.notificationEvent.findUnique({where:{id:orphan[0].id}});
 assert(orphanAfter,'Historical immutable notification lost');
 const originalBindings=await db.notificationEventTemplateBinding.count({where:{notificationId:orphan[0].id}});
 assert(originalBindings>=1,'Historical immutable binding lost');
 console.log(JSON.stringify({shadowOrphanInboxTests:'PASS',orphanEventHidden:true,markReadDenied:true,outboxSuppressed:true,nonAppointmentVisible:true,validAmong205StaleVisible:true,tenantScope:true,transactionRolledBack:true,immutableEvidencePreserved:true}));
})().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>db.$disconnect());
