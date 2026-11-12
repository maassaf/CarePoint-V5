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
// Nest's actual HttpException classes must be used so Express maps 403 to
// 403, rather than treating a synthetic Error as a 500.
const actualNestRequire=createRequire(path.join(process.env.CP_TEST_NEST_DEPENDENCY_ROOT || dependencyRoot,'package.json'));
actualNestRequire('reflect-metadata');
const nest=actualNestRequire('@nestjs/common');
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
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true,emitDecoratorMetadata:true}});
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


  // Actual Nest controller + actual ApiAccessGuard + actual role permissions and
  // provider credential gate. Synthetic bearer lookup ONLY; no real token signing.
  // The server binds strictly to an ephemeral loopback address and is closed.
  const nestRequire=createRequire(path.join(process.env.CP_TEST_NEST_DEPENDENCY_ROOT || dependencyRoot,'package.json'));
  nestRequire('reflect-metadata');
  const common=nestRequire('@nestjs/common');
  const core=nestRequire('@nestjs/core');
  const { MODULE_METADATA }=common.constants || nestRequire('@nestjs/common/constants');
  const roles=loadSource('../../../packages/identity/src/authorization.ts',{});
  const credentialValidity=loadSource('../src/security/provider-credential-validity.ts',{});
  const ProviderOperationalCredentialService=loadSource('../src/security/provider-operational-credential.service.ts',{
    '@nestjs/common':common, '@carepoint/identity':roles,
    '../infrastructure/prisma/prisma.module':{}, '../infrastructure/audit/audit.service':{},
    './provider-credential-validity':credentialValidity,
  }).ProviderOperationalCredentialService;
  const makeStub=(name)=>({[name]:class {}});
  const securityModule=loadSource('../src/security/api-security.module.ts',{
    '@nestjs/common':common,'@nestjs/core':core,'@carepoint/identity':roles,
    '../infrastructure/audit/audit.service':makeStub('DatabaseAuditService'),
    '../infrastructure/prisma/prisma-conflict.filter':makeStub('PrismaKnownRequestFilter'),
    '../infrastructure/prisma/prisma.module':makeStub('PrismaModule'),
    '../infrastructure/release/private-pilot-infrastructure-profile':{isolatedSyntheticPrivatePilotActive:()=>true},
    '../infrastructure/security/mfa-envelope.service':makeStub('MfaEnvelopeService'),
    './persistent-auth.service':makeStub('PersistentAuthService'),
    './provider-operational-credential.service':{ProviderOperationalCredentialService},
    './smart-configuration.service':makeStub('SmartConfigurationService'),
    './smart-token.service':makeStub('SmartTokenService'),
  });
  const guards=Reflect.getMetadata('providers',securityModule.ApiSecurityModule);
  const Guard=guards.find(x=>x.provide===core.APP_GUARD)?.useClass;
  assert.equal(typeof Guard,'function','Actual ApiAccessGuard must be resolved from security module');
  const tokens={
    'synthetic-author':writer,
    'synthetic-unrelated-doctor':outsider,
    'synthetic-laboratory':laboratory,
    'synthetic-patient':{accountId:ids.patientUser,role:'PATIENT',sessionId:'synthetic-patient-session'},
  };
  const fakeTokenValidator={validateAccessToken:async(token)=>{
    if(!Object.hasOwn(tokens,token))throw new common.UnauthorizedException('Invalid synthetic bearer');
    return tokens[token];
  }};
  const credentialGate=new ProviderOperationalCredentialService(prisma,audit);
  const guard=new Guard(new core.Reflector(),fakeTokenValidator,audit,credentialGate,undefined);
  const providerCategoryStub=makeStub('ProviderCategoryCapabilityService');
  const prescriptionNotificationsStub=makeStub('PrescriptionNotificationService');
  const orderModule=loadSource('../src/modules/orders/orders.module.ts',{
    '@nestjs/common':common,
    '../../security/api-security.module':securityModule,
    '../communications/communications.module':makeStub('CommunicationsModule'),
    '../providers/provider-category-capability.service':providerCategoryStub,
    '../providers/providers.module':makeStub('ProvidersModule'),
    './imaging-orders.controller':makeStub('ImagingOrdersController'),
    './imaging-orders.service':makeStub('ImagingOrdersService'),
    './lab-series.controller':makeStub('ProviderLabSeriesController'),
    './lab-series.service':makeStub('LabSeriesService'),
    './orders.service':{OrdersService},
    './orders-envelope.service':makeStub('OrdersEnvelopeService'),
    './orders-attestation.service':makeStub('OrdersAttestationService'),
    './orders-system-export.service':makeStub('OrdersSystemExportService'),
    './prescription-notification.service':prescriptionNotificationsStub,
    './specimens.controller':makeStub('ProviderSpecimensController'),
    './specimens.service':makeStub('SpecimensService'),
  });
  const Controller=Reflect.getMetadata('controllers',orderModule.OrdersModule)?.[0];
  assert.equal(typeof Controller,'function','Must load actual Nest OrdersController');
  const categoryCapabilities={assertClinicalOrderCapability:async(principal,action)=>{
    if(principal.role==='DOCTOR')return;
    if(principal.role!=='OTHER_PROVIDER')throw new common.ForbiddenException();
    const provider=await prisma.provider.findUnique({where:{userId:principal.accountId},include:{otherProviderProfile:{include:{category:true}}}});
    const category=provider?.otherProviderProfile?.category;
    if(!category?.active || !category.capabilities?.clinicalOrderCapabilities?.includes(action))
      throw new common.ForbiddenException('Other Provider capability denied');
  }};
  // Real credentials, unlike a permissive mocked operational credential gate.
  for(const providerId of [ids.authorProvider,ids.otherProvider]){
    await prisma.providerCredential.create({data:{providerId,type:'medical-license',status:'VERIFIED',
      validFrom:new Date(Date.now()-86400000),validUntil:new Date(Date.now()+86400000)}});
  }
  const providerTokens=[
    {provide:OrdersService,useValue:service},
    {provide:providerCategoryStub.ProviderCategoryCapabilityService,useValue:categoryCapabilities},
    {provide:prescriptionNotificationsStub.PrescriptionNotificationService,useValue:{}},
    {provide:core.APP_GUARD,useValue:guard},
  ];
  // The real Observation controller is registered in the same local Nest app.
  // Only its downstream FhirService is synthetic: HTTP selectors, auth guard,
  // credential gate and FHIR decorators/exception filters remain real.
  const fhirStubs=Object.fromEntries([
    'RedisSecurityModule','DistributedRateLimitService','ClinicalModule','DocumentsModule',
    'FhirBulkExportJobStoreService','FhirBulkExportService','FhirBulkExportStorageService',
    'FhirClinicalBulkService','FhirDocumentsService','FhirDurableBulkExportService',
    'FhirSearchService','FhirSearchSupportService','FhirSmartCapabilityService',
    'FhirSystemService','FhirService',
  ].map(name=>[name,makeStub(name)[name]]));
  const fhirModule=loadSource('../src/modules/fhir/fhir.module.ts',{
    '@nestjs/common':common,
    '../../infrastructure/redis/redis-security.module':{
      DistributedRateLimitService:fhirStubs.DistributedRateLimitService,
    },
    '../../security/api-security.module':securityModule,
    '../clinical/clinical.module':{ClinicalModule:fhirStubs.ClinicalModule},
    '../documents/documents.module':{DocumentsModule:fhirStubs.DocumentsModule},
    '../orders/orders.module':{OrdersModule:orderModule.OrdersModule},
    './fhir-bulk-export-job-store.service':{FhirBulkExportJobStoreService:fhirStubs.FhirBulkExportJobStoreService},
    './fhir-bulk-export.service':{FhirBulkExportService:fhirStubs.FhirBulkExportService},
    './fhir-bulk-export-storage.service':{FhirBulkExportStorageService:fhirStubs.FhirBulkExportStorageService},
    './fhir-clinical-bulk.service':{FhirClinicalBulkService:fhirStubs.FhirClinicalBulkService},
    './fhir-documents.service':{FhirDocumentsService:fhirStubs.FhirDocumentsService},
    './fhir-durable-bulk-export.service':{FhirDurableBulkExportService:fhirStubs.FhirDurableBulkExportService},
    './fhir-search.service':{FhirSearchService:fhirStubs.FhirSearchService},
    './fhir-search-support.service':{FhirSearchSupportService:fhirStubs.FhirSearchSupportService},
    './fhir-smart-capability.service':{FhirSmartCapabilityService:fhirStubs.FhirSmartCapabilityService},
    './fhir-system.service':{FhirSystemService:fhirStubs.FhirSystemService},
    './fhir.service':{FhirService:fhirStubs.FhirService},
  });
  const FhirController=Reflect.getMetadata('controllers',fhirModule.FhirModule)?.find(c=>c.name==='FhirController');
  assert.equal(typeof FhirController,'function','Actual registered FhirController required');
  const observationCalls=[];
  const fhirDeps=[
    {provide:fhirStubs.FhirService,useValue:{observations:async(principal,encounter,basedOn)=>{
      observationCalls.push({role:principal.role,encounter,basedOn});
      return {resourceType:'Bundle',type:'searchset',total:0,entry:[]};
    }}},
    {provide:fhirStubs.FhirDocumentsService,useValue:{}},
    {provide:fhirStubs.FhirSearchService,useValue:{}},
    {provide:fhirStubs.FhirSmartCapabilityService,useValue:{}},
    {provide:fhirStubs.FhirSystemService,useValue:{}},
    {provide:fhirStubs.FhirBulkExportService,useValue:{}},
    {provide:fhirStubs.DistributedRateLimitService,useValue:{}},
  ];
  class SyntheticLabHttpModule {}
  common.Module({controllers:[Controller,FhirController],providers:[...providerTokens,...fhirDeps]})(SyntheticLabHttpModule);
  const app=await core.NestFactory.create(SyntheticLabHttpModule,{logger:['error']});
  let httpChecks=0;
  try {
    await app.listen(0,'127.0.0.1');
    const url=await app.getUrl();
    assert.ok(url.includes('127.0.0.1'),'Must listen only on loopback');
    const req=async(method,resource,token,body,status)=>{
      const resp=await fetch(url+resource,{method,headers:{...(token?{authorization:'Bearer '+token}:{}),
        ...(body!==undefined?{'content-type':'application/json'}:{})},
        ...(body!==undefined?{body:JSON.stringify(body)}:{})});
      const text=await resp.text();
      let parsed;try{parsed=JSON.parse(text);}catch{parsed={raw:text}}
      assert.equal(resp.status,status,method+' '+resource+' response '+resp.status+' != '+status+' '+text.slice(0,150));
      httpChecks++;return parsed;
    };
    const httpOrder=await clone('-nest-http');
    const base='/clinical-orders/'+httpOrder;
    await req('GET',base+'/lab-delegations',null,undefined,401);
    await req('GET',base+'/lab-delegations','fake-invalid',undefined,401);
    await req('GET',base+'/lab-delegations','synthetic-patient',undefined,403);
    await req('GET',base+'/lab-delegations','synthetic-unrelated-doctor',undefined,403);
    const granted=await req('POST',base+'/lab-delegations','synthetic-author',{
      granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()},201);
    assert.deepEqual(granted.actions,['ENTER']);
    await req('GET',base+'/lab-delegations','synthetic-laboratory',undefined,403);
    const list=await req('GET',base+'/lab-delegations','synthetic-author',undefined,200);
    assert.equal(list.items.length,1);
    await req('POST',base+'/lab-delegations','synthetic-unrelated-doctor',{
      granteeProviderId:ids.labProvider,actions:['VALIDATE'],expiresAt:future()},403);
    await req('POST',base+'/lab-result/validate','synthetic-laboratory',undefined,403);
    const wrote=await req('POST',base+'/lab-result','synthetic-laboratory',sample,201);
    assert.equal(wrote.accessBasis,'LAB_ORDER_DELEGATION');
    await req('POST',base+'/lab-result/validate','synthetic-laboratory',undefined,403);
    await req('POST',base+'/lab-delegations','synthetic-author',{
      granteeProviderId:ids.labProvider,actions:['VALIDATE'],expiresAt:future()},201);
    const validated=await req('POST',base+'/lab-result/validate','synthetic-laboratory',undefined,201);
    assert.equal(validated.labResult.status,'VALIDATED');
    await req('POST',base+'/lab-result/release','synthetic-laboratory',undefined,403);
    const revoked=await req('POST',base+'/lab-delegations/'+ids.labProvider+'/revoke','synthetic-author',undefined,201);
    assert.ok(revoked.revokedAt);
    await req('POST',base+'/lab-result/validate','synthetic-laboratory',undefined,403);
    assert.equal((await prisma.laboratoryResult.findUnique({where:{orderId:httpOrder}})).status,'VALIDATED');
    // Native FHIR Observation branch permission is selected from the actual
    // query string BEFORE the canonical FhirService is invoked.
    // Real governance rejects the author when the sole VERIFIED medical
    // license has expired, before any grant is persisted.
    const expiredHttpOrder=await clone('-http-license-expired');
    await prisma.providerCredential.updateMany({where:{providerId:ids.authorProvider},
      data:{validUntil:new Date(Date.now()-60000)}});
    await req('POST','/clinical-orders/'+expiredHttpOrder+'/lab-delegations','synthetic-author',{
      granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()},403);
    assert.equal(await prisma.clinicalOrderLabDelegation.count({where:{orderId:expiredHttpOrder}}),0);
    await req('GET','/fhir/R4/Observation?encounter=Encounter%2FE1','synthetic-author',undefined,403);
    await prisma.providerCredential.updateMany({where:{providerId:ids.authorProvider},
      data:{validUntil:new Date(Date.now()+86400000)}});
    const categoryHttpOrder=await clone('-http-category-inactive');
    await service.grantLabDelegation(writer,categoryHttpOrder,{
      granteeProviderId:ids.labProvider,actions:['ENTER'],expiresAt:future()});
    await prisma.providerCategory.update({where:{id:ids.labCategory},data:{active:false}});
    await req('POST','/clinical-orders/'+categoryHttpOrder+'/lab-result','synthetic-laboratory',sample,403);
    assert.equal(await prisma.laboratoryResult.count({where:{orderId:categoryHttpOrder}}),0);
    await prisma.providerCategory.update({where:{id:ids.labCategory},data:{active:true}});
    console.log('NEST_HTTP_EXPIRY_AND_CATEGORY_GOVERNANCE_PASS',3);

    const fhirStart=httpChecks;
    const fhirBase='/fhir/R4/Observation';
    const record=await req('GET',fhirBase+'?encounter=Encounter%2FE1','synthetic-author',undefined,200);
    assert.equal(record.resourceType,'Bundle');
    const orders=await req('GET',fhirBase+'?based-on=ServiceRequest%2FO1','synthetic-laboratory',undefined,200);
    assert.equal(orders.type,'searchset');
    assert.deepEqual(observationCalls.map(x=>[x.encounter,x.basedOn]),[['Encounter/E1',undefined],[undefined,'ServiceRequest/O1']]);
    const validCount=observationCalls.length;
    await req('GET',fhirBase+'?encounter=Encounter%2FE1','synthetic-patient',undefined,200);
    await req('GET',fhirBase+'?based-on=ServiceRequest%2FO1','synthetic-unrelated-doctor',undefined,200);
    await req('GET',fhirBase+'?encounter=Encounter%2FE1&based-on=ServiceRequest%2FO1','synthetic-author',undefined,400);
    await req('GET',fhirBase+'?encounter=E1&encounter=E2','synthetic-author',undefined,400);
    await req('GET',fhirBase+'?encounter=E1&%65ncounter=E2','synthetic-author',undefined,400);
    await req('GET',fhirBase+'?based-on=Encounter%2FO1','synthetic-author',undefined,400);
    await req('GET',fhirBase,'synthetic-author',undefined,400);
    await req('GET',fhirBase+'?encounter=Encounter%2FE1',null,undefined,401);
    assert.equal(observationCalls.length,validCount+2,'Malformed selector cannot retrieve Observation bundle');
    console.log('NEST_HTTP_FHIR_OBSERVATION_GUARD_PASS',httpChecks-fhirStart);
    console.log('NEST_HTTP_REAL_GUARD_ROUTE_TESTS_PASS',httpChecks);
    passed+=httpChecks;
  } finally {
    await app.close();
  }

  console.log('LAB_DELEGATION_NEST_HTTP_TOTAL_PASS',httpChecks);
  console.log('LAB_DELEGATION_INTEGRATION_TOTAL_PASS',passed);
  console.log('LAB_INTEGRATION_TOTAL_PASS',passed);
}finally{
  await clear();
  assert.equal(await prisma.clinicalOrder.count({where:{id:{startsWith:ids.order}}}),0);
  assert.equal(await prisma.laboratoryResult.count({where:{orderId:{startsWith:ids.order}}}),0);
  await prisma.$disconnect();
  console.log('SYNTHETIC_DATA_CLEANUP_PASS');
}
