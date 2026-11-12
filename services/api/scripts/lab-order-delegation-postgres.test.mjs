// CarePoint V4 real Prisma/PostgreSQL synthetic integration; isolated DB only.
// Tests real OrdersService with a live PrismaClient, synthetic crypto collaborators,
// and real persisted rows. No production tokens, records, or network services.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const repoRequire=createRequire(import.meta.url);
const dependencyRoot=path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || path.dirname(fileURLToPath(new URL('../package.json',import.meta.url))));
const require=createRequire(path.join(dependencyRoot,'package.json'));
const { PrismaClient }=require('@prisma/client');
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const servicePath=fileURLToPath(new URL('../src/modules/orders/orders.service.ts',import.meta.url));
assert.equal(process.env.CP_ISOLATED_POSTGRES_LAB,'1','TEST_BLOCKED: only run with explicit synthetic isolated lab opt-in');
assert.match(process.env.DATABASE_URL || '', /carepoint_lab/, 'TEST_BLOCKED: database must be named carepoint_lab');
const nest={};
for(const [name,status] of [['BadRequestException',400],['ConflictException',409],['ForbiddenException',403],['NotFoundException',404]]){
  nest[name]=class extends Error { getStatus(){return status} };
}
nest.Injectable=()=>v=>v;
const emitted=ts.transpileModule(readFileSync(servicePath,'utf8'),{fileName:servicePath,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,emitDecoratorMetadata:false}});
assert.deepEqual(emitted.diagnostics?.filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
const mod={exports:{}};
vm.runInThisContext(`(function(require,module,exports){\n${emitted.outputText}\n})`,{filename:servicePath})((name)=>{
  if(name==='@nestjs/common')return nest;
  throw new Error('Unexpected import '+name);
},mod,mod.exports);
const { OrdersService }=mod.exports;
const prisma=new PrismaClient({datasources:{db:{url:process.env.DATABASE_URL}}});
const stamp=`lab-int-${process.pid}-${Date.now().toString(36)}`;
const ids={authorUser:stamp+'-author-user',otherUser:stamp+'-other-user',patientUser:stamp+'-patient-user',authorProvider:stamp+'-author-provider',otherProvider:stamp+'-other-provider',labUser:stamp+'-lab-user',labProvider:stamp+'-lab-provider',labCategory:stamp+'-lab-category',patient:stamp+'-patient',service:stamp+'-service',appointment:stamp+'-appointment',otherAppointment:stamp+'-other-appt',order:stamp+'-order'};
const now=new Date('2026-11-11T18:00:00.000Z');
const sample={observations:[{display:'Synthetic hemoglobin',value:14.2,unit:'g/dL'}]};
const writer={accountId:ids.authorUser,role:'DOCTOR',sessionId:'synthetic-author-session'};
const outsider={accountId:ids.otherUser,role:'DOCTOR',sessionId:'synthetic-other-session'};
// Load actual production audit-chain and clinical metadata code, with ONLY the
// outbound SIEM integration disabled for this no-network synthetic pilot.
function loadSource(relative, imports) {
  const file=fileURLToPath(new URL(relative,import.meta.url));
  const compiled=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,emitDecoratorMetadata:false}});
  assert.deepEqual(compiled.diagnostics?.filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
  const mod={exports:{}};
  vm.runInThisContext(`(function(require,module,exports){\n${compiled.outputText}\n})`,{filename:file})(
    (name)=>{if(!Object.hasOwn(imports,name))throw Error('Unexpected audit import '+name);return imports[name];},mod,mod.exports);
  return mod.exports;
}
const integrity=loadSource('../src/infrastructure/audit/audit-integrity.ts',{'node:crypto':require('node:crypto')});
const metadata=loadSource('../src/infrastructure/audit/clinical-audit-metadata.ts',{});
const auditModule=loadSource('../src/infrastructure/audit/audit.service.ts',{
  '@nestjs/common':nest,
  '@prisma/client':require('@prisma/client'),
  '../release/private-pilot-infrastructure-profile':{isolatedSyntheticPrivatePilotActive:()=>true},
  '../prisma/prisma.module':{},
  '../siem/siem-audit-outbox-store.service':{},
  '../siem/siem-outbox-worker.service':{},
  './clinical-audit-metadata':metadata,
  './audit-integrity':integrity,
});
const events=[];
const envelope={encrypt:async()=>({algorithm:'AES-256-GCM',keyId:'synthetic-key',wrappedKey:'synthetic-wrap',iv:'synthetic-iv',ciphertext:'synthetic-cipher'})};
const attestation={digest:()=> 'synthetic-digest', attest:async()=>({payloadDigest:'synthetic-digest',algorithm:'synthetic-attest',keyId:'synthetic-signer',signature:'synthetic-signature',signedAt:new Date('2026-11-11T18:01:00Z')})};
const audit=new auditModule.DatabaseAuditService(prisma,{enqueueInTransaction:async()=>{}},{wake:()=>{}});
const service=new OrdersService(prisma,audit,envelope,attestation,{});
// Once the mutation is committed, a denied post-write read must never conceal it.
service.getOrder=async(principal,orderId)=>{
  if(principal.accountId!==writer.accountId)throw new nest.ForbiddenException('Unrelated order read denied');
  return {id:orderId};
};
const failed403=async(promise)=>{
  let error;try { await promise; }catch(e){error=e;}
  assert.equal(error?.getStatus?.(),403,'Expected 403, got '+String(error));
};
const clear=async()=>{
  await prisma.laboratoryResult.deleteMany({where:{orderId:{startsWith:ids.order}}});
  await prisma.clinicalOrder.deleteMany({where:{id:{startsWith:ids.order}}});
  await prisma.appointment.deleteMany({where:{id:{in:[ids.appointment,ids.otherAppointment]}}});
  await prisma.service.deleteMany({where:{id:ids.service}});
  await prisma.patientProfile.deleteMany({where:{id:ids.patient}});
  await prisma.otherProviderProfile.deleteMany({where:{providerId:ids.labProvider}});
  await prisma.provider.deleteMany({where:{id:{in:[ids.authorProvider,ids.otherProvider,ids.labProvider]}}});
  await prisma.providerCategory.deleteMany({where:{id:ids.labCategory}});
  await prisma.user.deleteMany({where:{id:{in:[ids.authorUser,ids.otherUser,ids.patientUser,ids.labUser]}}});
};
let passed=0;
try{
  await prisma.$connect();
  console.log('PRISMA_POSTGRES_CONNECTED');
  // Clean only this fixed synthetic namespace; this DB contains no real users.
  await clear();
  for(const [id,role] of [[ids.authorUser,'DOCTOR'],[ids.otherUser,'DOCTOR'],[ids.patientUser,'PATIENT']]){
    await prisma.user.create({data:{id,email:id+'@carepoint.test',passwordHash:'synthetic-not-a-login',role,status:'ACTIVE'}});
  }
  await prisma.provider.create({data:{id:ids.authorProvider,userId:ids.authorUser,class:'DOCTOR',displayName:'Synthetic ordering doctor',status:'ACTIVE'}});
  await prisma.provider.create({data:{id:ids.otherProvider,userId:ids.otherUser,class:'DOCTOR',displayName:'Synthetic unrelated doctor',status:'ACTIVE'}});
  await prisma.patientProfile.create({data:{id:ids.patient,userId:ids.patientUser,firstName:'Synthetic',lastName:'Patient'}});
  await prisma.service.create({data:{id:ids.service,providerId:ids.authorProvider,name:'Synthetic Laboratory Service'}});
  for(const [id,providerId] of [[ids.appointment,ids.authorProvider],[ids.otherAppointment,ids.otherProvider]]){
    await prisma.appointment.create({data:{id,patientId:ids.patient,providerId,serviceId:ids.service,modality:'CLINIC',status:'CONFIRMED',startsAt:new Date(now.getTime()+(id===ids.otherAppointment?7200000:0)),endsAt:new Date(now.getTime()+(id===ids.otherAppointment?10800000:3600000))}});
  }
  await prisma.clinicalOrder.create({data:{id:ids.order,type:'LABORATORY',status:'SIGNED',patientId:ids.patient,providerId:ids.authorProvider,encounterRef:ids.appointment,algorithm:'AES-256-GCM',keyId:'synthetic-key',wrappedKey:'synthetic-wrap',iv:'synthetic-iv',ciphertext:'synthetic-cipher',payloadDigest:'synthetic-digest',signatureAlgorithm:'synthetic-attest',signatureKeyId:'synthetic-signer',signature:'synthetic-signature',signedAt:now}});
  console.log('SYNTHETIC_FK_SEED_PASS');passed++;
  await failed403(service.enterLabResult(outsider,ids.order,sample));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:ids.order}}),0);
  assert.equal(events.filter(x=>x.result==='SUCCESS').length,0);
  console.log('UNRELATED_DOCTOR_NO_INSERT_PASS');passed++;
  // The outsider has a confirmed appointment for the same patient; not this order.
  const found=await prisma.appointment.findFirst({where:{providerId:ids.otherProvider,patientId:ids.patient,status:'CONFIRMED'}});
  assert.ok(found);
  await failed403(service.enterLabResult(outsider,ids.order,sample,{sourceSystem:'synthetic-external',externalResultId:'ext-synthetic-1',externalOrderId:'ext-order-synthetic'}));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:ids.order}}),0);
  console.log('SAME_PATIENT_OTHER_APPOINTMENT_EXTERNAL_NO_INSERT_PASS');passed++;
  const res=await service.enterLabResult(writer,ids.order,sample);
  assert.equal(res.id,ids.order);
  const inserted=await prisma.laboratoryResult.findUnique({where:{orderId:ids.order}});
  assert.equal(inserted?.status,'ENTERED');
  assert.equal(inserted?.enteredByProviderId,ids.authorProvider);
  console.log('AUTHORIZED_AUTHOR_REAL_INSERT_PASS');passed++;
  await failed403(service.validateLabResult(outsider,ids.order));
  const unchanged=await prisma.laboratoryResult.findUnique({where:{orderId:ids.order}});
  assert.equal(unchanged?.status,'ENTERED');
  assert.equal(unchanged?.validatedByProviderId,null);
  assert.equal(unchanged?.validationSignature,null);
  console.log('UNRELATED_DOCTOR_NO_UPDATE_PASS');passed++;
  const validated=await service.validateLabResult(writer,ids.order);
  assert.equal(validated.id,ids.order);
  const updated=await prisma.laboratoryResult.findUnique({where:{orderId:ids.order}});
  assert.equal(updated?.status,'VALIDATED');
  assert.equal(updated?.validatedByProviderId,ids.authorProvider);
  assert.equal(updated?.validationSignature,'synthetic-signature');
  console.log('AUTHORIZED_AUTHOR_REAL_VALIDATE_PASS');passed++;
  // REAL delegated laboratory workflow. All actions are scoped to individual order IDs.
  const orderData=await prisma.clinicalOrder.findUnique({where:{id:ids.order}});
  assert.ok(orderData);
  const {id:_oldId, createdAt:_createdAt, updatedAt:_updatedAt, ...orderFields}=orderData;
  const clone=async(suffix)=>{
    const id=ids.order+suffix;
    await prisma.clinicalOrder.create({data:{...orderFields,id}});
    return id;
  };
  const future=()=>new Date(Date.now()+3600000).toISOString();
  const order2=await clone('-delegated');
  const grant=await service.grantLabDelegation(writer,order2,{
    granteeProviderId:ids.otherProvider,actions:['ENTER'],expiresAt:future(),
  });
  assert.deepEqual(grant.actions,['ENTER']);
  assert.equal(grant.granteeProviderId,ids.otherProvider);
  assert.equal((await prisma.clinicalOrderLabDelegation.count({where:{orderId:order2}})),1);
  const auditGrants=await prisma.auditEvent.count({where:{action:'LAB_ORDER_DELEGATION_GRANTED',objectId:order2}});
  assert.equal(auditGrants,1);
  const grantAudit=await prisma.auditEvent.findFirst({where:{action:'LAB_ORDER_DELEGATION_GRANTED',objectId:order2}});
  assert.equal(grantAudit?.metadata?.granteeProviderId,ids.otherProvider);
  assert.deepEqual(grantAudit?.metadata?.actions,['ENTER']);
  assert.ok(grantAudit?.id);
  const integrityGrant=await prisma.auditIntegrityRecord.findUnique({where:{auditEventId:grantAudit.id}});
  assert.match(integrityGrant?.eventHash||'', /^[a-f0-9]{64}$/);
  console.log('ORDER_SCOPED_GRANT_REAL_PERSISTENCE_AUDIT_PASS');passed++;

  const delegatedEntry=await service.enterLabResult(outsider,order2,sample);
  assert.equal(delegatedEntry.accessBasis,'LAB_ORDER_DELEGATION');
  assert.equal(Object.hasOwn(delegatedEntry,'patientId'),false);
  assert.equal(Object.hasOwn(delegatedEntry,'data'),false);
  const delegatedEntered=await prisma.laboratoryResult.findUnique({where:{orderId:order2}});
  assert.equal(delegatedEntered?.status,'ENTERED');
  assert.equal(delegatedEntered?.enteredByProviderId,ids.otherProvider);
  console.log('DELEGATE_ENTER_REAL_INSERT_MINIMUM_RESPONSE_PASS');passed++;

  await failed403(service.validateLabResult(outsider,order2));
  assert.equal((await prisma.laboratoryResult.findUnique({where:{orderId:order2}})).status,'ENTERED');
  console.log('ENTER_ONLY_GRANT_CANNOT_VALIDATE_PASS');passed++;

  const renewal=await service.grantLabDelegation(writer,order2,{granteeProviderId:ids.otherProvider,actions:['VALIDATE'],expiresAt:future()});
  assert.deepEqual(renewal.actions,['VALIDATE']);
  const delegatedValidated=await service.validateLabResult(outsider,order2);
  assert.equal(delegatedValidated.accessBasis,'LAB_ORDER_DELEGATION');
  assert.equal(delegatedValidated.labResult.status,'VALIDATED');
  assert.equal((await prisma.laboratoryResult.findUnique({where:{orderId:order2}})).validatedByProviderId,ids.otherProvider);
  console.log('VALIDATE_ONLY_GRANT_REAL_UPDATE_PASS');passed++;

  const listed=await service.listLabDelegations(writer,order2);
  assert.equal(listed.items.length,1);
  assert.deepEqual(listed.items[0].actions,['VALIDATE']);
  await failed403(service.listLabDelegations(outsider,order2));
  await failed403(service.revokeLabDelegation(outsider,order2,ids.otherProvider));
  console.log('DELEGATION_LIST_RESTRICTED_TO_AUTHOR_PASS');passed++;

  const revoked=await service.revokeLabDelegation(writer,order2,ids.otherProvider);
  assert.ok(revoked.revokedAt instanceof Date);
  assert.equal(await prisma.auditEvent.count({where:{action:'LAB_ORDER_DELEGATION_REVOKED',objectId:order2}}),1);
  console.log('REVOCATION_REAL_DB_AUDIT_PASS');passed++;

  const order3=await clone('-revoked');
  await service.grantLabDelegation(writer,order3,{granteeProviderId:ids.otherProvider,actions:['ENTER'],expiresAt:future()});
  await service.revokeLabDelegation(writer,order3,ids.otherProvider);
  await failed403(service.enterLabResult(outsider,order3,sample));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order3}}),0);
  console.log('REVOKED_DELEGATION_NO_INSERT_PASS');passed++;

  const order4=await clone('-expired');
  await service.grantLabDelegation(writer,order4,{granteeProviderId:ids.otherProvider,actions:['ENTER'],expiresAt:future()});
  await prisma.clinicalOrderLabDelegation.update({where:{orderId_granteeProviderId:{orderId:order4,granteeProviderId:ids.otherProvider}},data:{expiresAt:new Date(Date.now()-60000)}});
  await failed403(service.enterLabResult(outsider,order4,sample));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order4}}),0);
  console.log('EXPIRED_DELEGATION_NO_INSERT_PASS');passed++;

  const order5=await clone('-unassigned');
  await failed403(service.enterLabResult(outsider,order5,sample));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order5}}),0);
  console.log('WRONG_ORDER_NO_PATIENT_WIDE_ACCESS_PASS');passed++;

  const order6=await clone('-concurrent');
  await service.grantLabDelegation(writer,order6,{granteeProviderId:ids.otherProvider,actions:['ENTER'],expiresAt:future()});
  const races=await Promise.allSettled([
    service.enterLabResult(outsider,order6,sample),
    service.enterLabResult(outsider,order6,sample),
  ]);
  assert.equal(races.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(races.filter(x=>x.status==='rejected').length,1);
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order6}}),1);
  console.log('CONCURRENT_DELEGATE_SINGLE_INSERT_PASS');passed++;

  const order7=await clone('-revoke-race');
  await service.grantLabDelegation(writer,order7,{granteeProviderId:ids.otherProvider,actions:['ENTER'],expiresAt:future()});
  const contest=await Promise.allSettled([
    service.revokeLabDelegation(writer,order7,ids.otherProvider),
    service.enterLabResult(outsider,order7,sample),
  ]);
  assert.equal(contest[0].status,'fulfilled','Revocation must complete');
  const countAfter=await prisma.laboratoryResult.count({where:{orderId:order7}});
  assert.ok(countAfter===0 || countAfter===1);
  // Regardless of who took the lock first, once revoke committed no later insert.
  const freshAttempt=await Promise.allSettled([service.enterLabResult(outsider,order7,sample)]);
  assert.equal(freshAttempt[0].status,'rejected');
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order7}}),countAfter);
  console.log('REVOKE_VERSUS_WRITE_SERIALIZATION_PASS');passed++;

  const order8=await clone('-invalid-grant');
  await failed403(service.grantLabDelegation(outsider,order8,{granteeProviderId:ids.authorProvider,actions:['ENTER'],expiresAt:future()}));
  assert.equal(await prisma.clinicalOrderLabDelegation.count({where:{orderId:order8}}),0);
  console.log('NON_AUTHOR_GRANT_DENIED_PASS');passed++;

  const order9=await clone('-bad-input');
  let invalidError;
  try{await service.grantLabDelegation(writer,order9,{granteeProviderId:ids.otherProvider,actions:['ENTER','ENTER'],expiresAt:future()});}catch(e){invalidError=e;}
  assert.equal(invalidError?.getStatus?.(),400);
  assert.equal(await prisma.clinicalOrderLabDelegation.count({where:{orderId:order9}}),0);
  console.log('DUPLICATED_ACTION_REJECTED_PASS');passed++;

  const labAudits=await prisma.auditEvent.findMany({where:{actorId:{in:[ids.authorUser,ids.otherUser]},objectId:{not:null},action:{in:['LAB_RESULT_ENTERED','LAB_RESULT_VALIDATED','LAB_ORDER_DELEGATION_GRANTED','LAB_ORDER_DELEGATION_REVOKED']}},select:{id:true,metadata:true}});
  const eventIDs=labAudits.map(e=>e.id);
  const immutableCount=await prisma.auditIntegrityRecord.count({where:{auditEventId:{in:eventIDs}}});
  assert.ok(immutableCount>0,'Real hash-chain records must exist');
  assert.equal(immutableCount,eventIDs.length,'Every clinical audit event must have a matching integrity record');
  const head=await prisma.auditIntegrityHead.findUnique({where:{id:'default'}});
  assert.match(head?.lastEventHash||'',/^[a-f0-9]{64}$/);
  console.log('TRANSACTIONAL_LAB_AUDIT_EVIDENCE_PASS');passed++;

  // OTHER_PROVIDER is the primary legitimate laboratory-delegation consumer.
  await prisma.user.create({data:{id:ids.labUser,email:ids.labUser+'@carepoint.test',passwordHash:'synthetic-not-a-login',role:'OTHER_PROVIDER',status:'ACTIVE'}});
  await prisma.providerCategory.create({data:{id:ids.labCategory,slug:ids.labCategory,labels:{en:'Synthetic laboratory'},family:'DIAGNOSTIC',active:true,requiredCredentialTypes:[],capabilities:{clinicalOrderCapabilities:['LAB_RESULT_ENTRY','LAB_RESULT_VALIDATE']}}});
  await prisma.provider.create({data:{id:ids.labProvider,userId:ids.labUser,class:'OTHER_PROVIDER',displayName:'Synthetic laboratory provider',status:'ACTIVE'}});
  await prisma.otherProviderProfile.create({data:{providerId:ids.labProvider,categoryId:ids.labCategory}});
  const laboratory={accountId:ids.labUser,role:'OTHER_PROVIDER',sessionId:'synthetic-lab-session'};
  const order10=await clone('-other-provider');
  const labGrant=await service.grantLabDelegation(writer,order10,{granteeProviderId:ids.labProvider,actions:['ENTER','VALIDATE'],expiresAt:future()});
  assert.deepEqual(labGrant.actions,['ENTER','VALIDATE']);
  const labEntry=await service.enterLabResult(laboratory,order10,sample);
  assert.equal(labEntry.accessBasis,'LAB_ORDER_DELEGATION');
  const labValidation=await service.validateLabResult(laboratory,order10);
  assert.equal(labValidation.labResult.status,'VALIDATED');
  assert.equal((await prisma.laboratoryResult.findUnique({where:{orderId:order10}}))?.validatedByProviderId,ids.labProvider);
  console.log('OTHER_PROVIDER_DELEGATED_ENTRY_AND_VALIDATION_PASS');passed++;

  const order11=await clone('-other-deactivated');
  await service.grantLabDelegation(writer,order11,{granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()});
  await prisma.providerCategory.update({where:{id:ids.labCategory},data:{active:false}});
  await failed403(service.enterLabResult(laboratory,order11,sample));
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:order11}}),0);
  console.log('DEACTIVATED_PROVIDER_CATEGORY_NO_LAB_WRITE_PASS');passed++;

  const order12=await clone('-other-inactive-grant');
  await failed403(service.grantLabDelegation(writer,order12,{granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()}));
  assert.equal(await prisma.clinicalOrderLabDelegation.count({where:{orderId:order12}}),0);
  console.log('DEACTIVATED_CATEGORY_CANNOT_BE_GRANTED_PASS');passed++;

  await prisma.providerCategory.update({where:{id:ids.labCategory},data:{active:true,capabilities:{clinicalOrderCapabilities:[]}}});
  const order13=await clone('-other-missing-capability');
  await failed403(service.grantLabDelegation(writer,order13,{granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()}));
  assert.equal(await prisma.clinicalOrderLabDelegation.count({where:{orderId:order13}}),0);
  console.log('OTHER_PROVIDER_WITHOUT_ENTRY_CAPABILITY_DENIED_PASS');passed++;
  await prisma.providerCategory.update({where:{id:ids.labCategory},data:{capabilities:{clinicalOrderCapabilities:['LAB_RESULT_ENTRY','LAB_RESULT_VALIDATE']}}});


  console.log('LAB_DELEGATION_INTEGRATION_TOTAL_PASS',passed);
  console.log('LAB_INTEGRATION_TOTAL_PASS',passed);
}finally{
  await clear();
  assert.equal(await prisma.clinicalOrder.count({where:{id:{startsWith:ids.order}}}),0);
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:{startsWith:ids.order}}}),0);
  await prisma.$disconnect();
  console.log('SYNTHETIC_DATA_CLEANUP_PASS');
}
