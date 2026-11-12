// CarePoint V4 real Prisma/PostgreSQL synthetic integration; isolated DB only.
// Tests real OrdersService with a live PrismaClient, synthetic crypto collaborators,
// and real persisted rows. No production tokens, records, or network services.
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const repoRequire=createRequire(import.meta.url);
const dependencyRoot=path.resolve(process.env.CP_TEST_DEPENDENCY_ROOT || path.dirname(fileURLToPath(new URL('../package.json',import.meta.url))));
const require=createRequire(path.join(dependencyRoot,'package.json'));
const { PrismaClient }=require('@prisma/client');
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const servicePath=fileURLToPath(new URL('../src/modules/orders/orders.service.ts',import.meta.url));
assert.equal(process.env.CP_ISOLATED_POSTGRES_LAB,'1','TEST_BLOCKED: only run with explicit synthetic isolated lab opt-in');
assert.match(process.env.DATABASE_URL || '', /carepoint_lab/, 'TEST_BLOCKED: database must be named carepoint_lab');
// Guard against pointing this destructive synthetic-data test at a remote DB.
const labDatabase=new URL(process.env.DATABASE_URL);
assert.equal(labDatabase.pathname,'/carepoint_lab','TEST_BLOCKED: unexpected database name');
assert.equal(labDatabase.username,'carepoint_lab','TEST_BLOCKED: unexpected database user');
assert.equal(labDatabase.hostname,'localhost','TEST_BLOCKED: external DB hostname forbidden');
const socket=labDatabase.searchParams.get('host');
const rootlessLabDirectory=path.join(process.env.HOME || '/home/mcpobserver',
  '.local/opt/carepoint-v4-lab');
assert.ok(socket && path.dirname(socket)===rootlessLabDirectory &&
  /^pg-socket-lab-[A-Za-z0-9-]+$/.test(path.basename(socket)),
  'TEST_BLOCKED: only rootless CarePoint lab Unix sockets are allowed');
assert.equal(realpathSync(socket),socket,
  'TEST_BLOCKED: database Unix socket directory must not be a symlink');
assert.equal(labDatabase.password,'','TEST_BLOCKED: lab DB credentials must not use production passwords');
assert.equal(process.env.NODE_ENV,'development','TEST_BLOCKED: production/test app runtimes forbidden');
assert.equal(process.env.CAREPOINT_TEST_ENFORCE_PRIVILEGED_MFA,'true',
  'TEST_BLOCKED: privileged MFA must be enforced during real session verification');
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
const ids={authorUser:stamp+'-author-user',otherUser:stamp+'-other-user',patientUser:stamp+'-patient-user',foreignUser:stamp+'-foreign-user',foreignPatient:stamp+'-foreign-patient',authorProvider:stamp+'-author-provider',otherProvider:stamp+'-other-provider',labUser:stamp+'-lab-user',labProvider:stamp+'-lab-provider',labCategory:stamp+'-lab-category',patient:stamp+'-patient',service:stamp+'-service',appointment:stamp+'-appointment',otherAppointment:stamp+'-other-appt',order:stamp+'-order'};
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
const cryptoOrderIds=[];
const failed403=async(promise)=>{
  let error;try { await promise; }catch(e){error=e;}
  assert.equal(error?.getStatus?.(),403,'Expected 403, got '+String(error));
};
const clear=async()=>{
  // Notification binding/audit provenance is database-immutable by design.
  // Do NOT delete it or bypass the trigger. It remains only until the isolated
  // networkless PostgreSQL container is destroyed after verification.
  if(cryptoOrderIds.length){
    await prisma.laboratoryResult.deleteMany({where:{orderId:{in:cryptoOrderIds}}});
    await prisma.clinicalOrder.deleteMany({where:{id:{in:cryptoOrderIds}}});
  }
  await prisma.laboratoryResult.deleteMany({where:{orderId:{startsWith:ids.order}}});
  await prisma.clinicalOrder.deleteMany({where:{id:{startsWith:ids.order}}});
  await prisma.appointment.deleteMany({where:{id:{in:[ids.appointment,ids.otherAppointment]}}});
  await prisma.service.deleteMany({where:{id:ids.service}});
  await prisma.patientProfile.deleteMany({where:{id:{in:[ids.patient,ids.foreignPatient]}}});
  await prisma.otherProviderProfile.deleteMany({where:{providerId:ids.labProvider}});
  await prisma.provider.deleteMany({where:{id:{in:[ids.authorProvider,ids.otherProvider,ids.labProvider]}}});
  await prisma.providerCategory.deleteMany({where:{id:ids.labCategory}});
  await prisma.user.deleteMany({where:{id:{in:[ids.authorUser,ids.otherUser,ids.patientUser,ids.labUser,ids.foreignUser]}}});
};
let passed=0;
try{
  await prisma.$connect();
  console.log('PRISMA_POSTGRES_CONNECTED');
  // This test uses a unique random synthetic namespace in an ephemeral PG
  // container. Do NOT remove immutable audit/notification template bindings.
  // Full fixture destruction happens when the networkless container is stopped.
  for(const [id,role] of [[ids.authorUser,'DOCTOR'],[ids.otherUser,'DOCTOR'],[ids.patientUser,'PATIENT'],[ids.foreignUser,'PATIENT']]){
    await prisma.user.create({data:{id,email:id+'@carepoint.test',passwordHash:'synthetic-not-a-login',role,status:'ACTIVE'}});
  }
  await prisma.provider.create({data:{id:ids.authorProvider,userId:ids.authorUser,class:'DOCTOR',displayName:'Synthetic ordering doctor',status:'ACTIVE'}});
  await prisma.provider.create({data:{id:ids.otherProvider,userId:ids.otherUser,class:'DOCTOR',displayName:'Synthetic unrelated doctor',status:'ACTIVE'}});
  await prisma.patientProfile.create({data:{id:ids.patient,userId:ids.patientUser,firstName:'Synthetic',lastName:'Patient'}});
  await prisma.patientProfile.create({data:{id:ids.foreignPatient,userId:ids.foreignUser,firstName:'ForeignSynthetic',lastName:'Patient'}});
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
  // REAL native sessions: cryptographically random opaque bearer tokens,
  // stored only as SHA-256 token hashes and verified via PersistentAuthService.
  // These are NOT JWTs and are never logged or transmitted outside loopback.
  const depsBase=process.env.CP_TEST_NEST_DEPENDENCY_ROOT || dependencyRoot;
  const identity=await import(pathToFileURL(path.join(depsBase,'packages/identity/dist/index.js')).href);
  const mfaPolicy=loadSource('../src/security/privileged-mfa-policy.ts',{});
  const PersistentAuthService=loadSource('../src/security/persistent-auth.service.ts',{
    '@nestjs/common':common,
    '@carepoint/identity':identity,
    'node:crypto':nestRequire('node:crypto'),
    '../infrastructure/prisma/prisma.module':{PrismaService:class PrismaService {}},
    '../infrastructure/audit/audit.service':{DatabaseAuditService:auditModule.DatabaseAuditService},
    '../infrastructure/security/mfa-envelope.service':{MfaEnvelopeService:class MfaEnvelopeService {}},
    './privileged-mfa-policy':mfaPolicy,
  }).PersistentAuthService;
  const auth=new PersistentAuthService(prisma,audit,{});
  const nowSessions=Date.now();
  const tokenSessions={};
  const createLiveSession=async(key,userId,assured)=>{
    const token=randomBytes(48).toString('base64url');
    const id=(assured?'sesmfa_':'ses_')+randomUUID();
    await prisma.authSession.create({data:{
      id,userId,accessTokenHash:identity.tokenHash(token),
      refreshTokenHash:identity.tokenHash(randomBytes(48).toString('base64url')),
      expiresAt:new Date(nowSessions+15*60*1000),
      refreshExpiresAt:new Date(nowSessions+30*24*60*60*1000),
    }});
    tokenSessions[key]={id,token};
  };
  for(const id of [ids.authorUser,ids.otherUser,ids.labUser]){
    await prisma.mfaEnrollment.create({data:{userId:id,keyId:'synthetic-mfa-key',
      wrappedKey:'synthetic-wrap',iv:'synthetic-iv',secretCiphertext:'synthetic-cipher',
      enabledAt:new Date(nowSessions-60000)}});
  }
  await createLiveSession('synthetic-author',ids.authorUser,true);
  await createLiveSession('synthetic-unrelated-doctor',ids.otherUser,true);
  await createLiveSession('synthetic-laboratory',ids.labUser,true);
  // Unlike hand-seeded doctor sessions, the patient token is actually ISSUED
  // by PersistentAuthService.login using a real scrypt password verifier.
  const patientPass=randomBytes(32).toString('base64url');
  const patientHash=await identity.hashPasswordAsync(patientPass);
  await prisma.user.update({where:{id:ids.patientUser},data:{passwordHash:patientHash}});
  const patientLogin=await auth.login(ids.patientUser+'@carepoint.test',patientPass);
  assert.equal(typeof patientLogin.accessToken,'string');
  tokenSessions['synthetic-patient']={id:patientLogin.sessionId,token:patientLogin.accessToken};
  // Doctor password authentication must issue an MFA challenge, NEVER a bearer.
  const doctorPass=randomBytes(32).toString('base64url');
  await prisma.user.update({where:{id:ids.authorUser},data:{passwordHash:await identity.hashPasswordAsync(doctorPass)}});
  const doctorLogin=await auth.login(ids.authorUser+'@carepoint.test',doctorPass);
  assert.equal(doctorLogin.requiresMfa,true);
  assert.equal(Object.hasOwn(doctorLogin,'accessToken'),false);
  const pendingMfa=await prisma.authChallenge.findUnique({where:{id:doctorLogin.challengeId}});
  assert.equal(pendingMfa?.type,'MFA_LOGIN');
  console.log('PERSISTENT_AUTH_DOCTOR_LOGIN_MFA_CHALLENGE_PASS');
  passed++;
  console.log('PERSISTENT_AUTH_PATIENT_LOGIN_AND_SESSION_ISSUED_PASS');
  const credentialGate=new ProviderOperationalCredentialService(prisma,audit);
  const guard=new Guard(new core.Reflector(),auth,audit,credentialGate,undefined);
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
      const resp=await fetch(url+resource,{method,headers:{...(token?{authorization:'Bearer '+(tokenSessions[token]?.token ?? token)}:{}),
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
    // Native persisted-session negative controls; credential failures must
    // happen BEFORE clinical object service invocation and with HTTP 401.
    const authProbe='/fhir/R4/Observation?encounter=Encounter%2FE1';
    const beforeAuthDenials=observationCalls.length;
    await prisma.authSession.update({where:{id:tokenSessions['synthetic-unrelated-doctor'].id},
      data:{expiresAt:new Date(Date.now()-60000)}});
    await req('GET',authProbe,'synthetic-unrelated-doctor',undefined,401);
    await prisma.authSession.update({where:{id:tokenSessions['synthetic-unrelated-doctor'].id},
      data:{expiresAt:new Date(Date.now()+15*60*1000)}});
    console.log('PERSISTENT_AUTH_EXPIRED_TOKEN_DENIED_PASS');

    await prisma.user.update({where:{id:ids.labUser},data:{status:'SUSPENDED'}});
    await req('GET','/clinical-orders/'+httpOrder+'/lab-delegations','synthetic-laboratory',undefined,401);
    await prisma.user.update({where:{id:ids.labUser},data:{status:'ACTIVE'}});
    console.log('PERSISTENT_AUTH_SUSPENDED_ACCOUNT_DENIED_PASS');

    await req('GET',authProbe,'synthetic-patient',undefined,200);
    await auth.revokeSession({accountId:ids.patientUser,role:'PATIENT',sessionId:patientLogin.sessionId},patientLogin.sessionId);
    await req('GET',authProbe,'synthetic-patient',undefined,401);
    assert.ok((await prisma.authSession.findUnique({where:{id:patientLogin.sessionId}})).revokedAt);
    console.log('PERSISTENT_AUTH_REVOKED_PATIENT_SESSION_DENIED_PASS');

    await createLiveSession('synthetic-doctor-without-mfa',ids.authorUser,false);
    await req('GET',authProbe,'synthetic-doctor-without-mfa',undefined,401);
    assert.ok((await prisma.authSession.findUnique({where:{id:tokenSessions['synthetic-doctor-without-mfa'].id}})).revokedAt,
      'Missing MFA assurance must revoke privileged native session');
    console.log('PERSISTENT_AUTH_PRIVILEGED_SESSION_MFA_REVOKE_PASS');
    assert.equal(observationCalls.length,beforeAuthDenials+1,
      'Only valid patient-auth probe may retrieve new clinical Observation data');
    // req() increments httpChecks for each HTTP response, including the five above.
    console.log('PERSISTENT_AUTH_REAL_DB_NEGATIVE_CONTROLS_PASS',5);
    passed+=httpChecks;
  } finally {
    await app.close();
  }

  // Real canonical object ACL and FHIR ServiceRequest -> Observation facade.
  // The synthetic envelope/attestation collaborators are intentionally retained:
  // this checks authorization/release state, NOT cryptographic signature validity.
  let aclChecks=0;
  const canonicalEnvelope={...envelope,decrypt:async()=>({
    tests:[{display:'Synthetic blood panel'}],priority:'ROUTINE',
    observations:[{display:'Synthetic hemoglobin',value:14.2,unit:'g/dL'}],
  })};
  const canonicalAttestation={...attestation,verify:async()=>true};
  const canonicalOrders=new OrdersService(prisma,audit,canonicalEnvelope,canonicalAttestation,{});
  const fhirClinical=loadSource('../src/modules/fhir/fhir.service.ts',{
    '@nestjs/common':nest,
    '@carepoint/identity':identity,
    '../../infrastructure/prisma/prisma.module':{PrismaService:class PrismaService {}},
    '../../infrastructure/audit/audit.service':{DatabaseAuditService:auditModule.DatabaseAuditService},
    '../clinical/clinical.service':{ClinicalService:class ClinicalService {}},
    '../orders/orders.service':{OrdersService},
  }).FhirService;
  const canonicalFhir=new fhirClinical(prisma,audit,{},canonicalOrders);
  const patientPrincipal={accountId:ids.patientUser,role:'PATIENT',sessionId:patientLogin.sessionId};
  const foreignPrincipal={accountId:ids.foreignUser,role:'PATIENT',sessionId:'synthetic-foreign-session'};
  const authored=await canonicalOrders.getOrder(writer,ids.order);
  assert.equal(authored.accessBasis,'OWN_AUTHORSHIP');aclChecks++;
  const patientBefore=await canonicalOrders.getOrder(patientPrincipal,ids.order);
  assert.equal(patientBefore.accessBasis,'PATIENT_SELF');
  assert.equal(patientBefore.labResult.released,false);
  assert.equal(Object.hasOwn(patientBefore.labResult,'data'),false);aclChecks++;
  await failed403(canonicalOrders.getOrder(foreignPrincipal,ids.order));aclChecks++;
  const care=await canonicalOrders.getOrder(outsider,ids.order);
  assert.equal(care.accessBasis,'TREATMENT_RELATIONSHIP');aclChecks++;
  // Remove treatment relationship, so consent is the ONLY remaining basis.
  await prisma.appointment.update({where:{id:ids.otherAppointment},data:{
    startsAt:new Date('2020-01-01T00:00:00Z'),endsAt:new Date('2020-01-01T01:00:00Z')}});
  await failed403(canonicalOrders.getOrder(outsider,ids.order));aclChecks++;
  const orderConsent=await prisma.consent.create({data:{patientId:ids.patient,providerId:ids.otherProvider,
    scope:'CLINICAL_ORDER_READ',version:'clinical-orders-v1',purpose:'TREATMENT',state:'GRANTED',
    expiresAt:new Date(Date.now()+3600000)}});
  const consentRead=await canonicalOrders.getOrder(outsider,ids.order);
  assert.equal(consentRead.accessBasis,'PATIENT_CONSENT');aclChecks++;
  const beforeRelease=await canonicalFhir.labObservationsForServiceRequest(patientPrincipal,'ServiceRequest/'+ids.order);
  assert.equal(beforeRelease.resourceType,'Bundle');
  assert.equal(beforeRelease.total,0,'Unreleased result must not appear in Patient FHIR observations');aclChecks++;
  await prisma.consent.update({where:{id:orderConsent.id},data:{state:'REVOKED',revokedAt:new Date()}});
  await failed403(canonicalOrders.getOrder(outsider,ids.order));
  await failed403(canonicalFhir.labObservationsForServiceRequest(outsider,'ServiceRequest/'+ids.order));aclChecks++;
  await prisma.laboratoryResult.update({where:{orderId:ids.order},data:{status:'RELEASED',
    releasedAt:new Date(),releasedByProviderId:ids.authorProvider}});
  const released=await canonicalFhir.labObservationsForServiceRequest(patientPrincipal,'ServiceRequest/'+ids.order);
  assert.equal(released.total,1);
  assert.equal(released.entry[0]?.resource?.resourceType,'Observation');
  assert.equal(released.entry[0]?.resource?.valueQuantity?.value,14.2);aclChecks++;
  await failed403(canonicalFhir.labObservationsForServiceRequest(foreignPrincipal,'ServiceRequest/'+ids.order));aclChecks++;
  console.log('CANONICAL_OBJECT_ACL_AND_FHIR_RELEASE_TESTS_PASS',aclChecks);
  passed+=aclChecks;

  // Second real Nest HTTP app: native hashed sessions + real FhirController
  // + real FhirService + real OrdersService object ACL and release enforcement.
  // Only PHI envelope decrypt and clinical signatures are synthetic fixtures.
  const canonicalProviders=fhirDeps.map((provider)=>provider.provide===fhirStubs.FhirService
    ? {...provider,useValue:canonicalFhir} : provider);
  class SyntheticCanonicalFhirHttpModule {}
  common.Module({controllers:[FhirController],providers:[
    ...canonicalProviders,{provide:core.APP_GUARD,useValue:guard}
  ]})(SyntheticCanonicalFhirHttpModule);
  const canonicalApp=await core.NestFactory.create(SyntheticCanonicalFhirHttpModule,{logger:false});
  let canonicalHttpChecks=0;
  try {
    await canonicalApp.listen(0,'127.0.0.1');
    const origin=await canonicalApp.getUrl();
    assert.ok(origin.includes('127.0.0.1'));
    const nativeReq=async(tokenKey,status)=>{
      const url=origin+'/fhir/R4/Observation?based-on='+encodeURIComponent('ServiceRequest/'+ids.order);
      const resp=await fetch(url,{headers:{authorization:'Bearer '+tokenSessions[tokenKey].token}});
      const data=await resp.json();
      assert.equal(resp.status,status,'Real canonical FHIR status '+resp.status+' expected '+status+' '+JSON.stringify(data).slice(0,200));
      if(status===403)assert.equal(data.resourceType,'OperationOutcome','Forbidden FHIR response must be OperationOutcome');
      canonicalHttpChecks++;
      return data;
    };
    const authorBundle=await nativeReq('synthetic-author',200);
    assert.equal(authorBundle.total,1);
    await nativeReq('synthetic-unrelated-doctor',403);
    await createLiveSession('synthetic-foreign-patient',ids.foreignUser,false);
    await nativeReq('synthetic-foreign-patient',403);
    const patientFresh=await auth.login(ids.patientUser+'@carepoint.test',patientPass);
    assert.ok(patientFresh.accessToken);
    tokenSessions['synthetic-patient-fresh']={id:patientFresh.sessionId,token:patientFresh.accessToken};
    const patientReleased=await nativeReq('synthetic-patient-fresh',200);
    assert.equal(patientReleased.total,1);
    // Explicit write-only lab delegation is NOT an implied clinical read grant.
    await nativeReq('synthetic-laboratory',403);
    await prisma.consent.update({where:{id:orderConsent.id},data:{state:'GRANTED',revokedAt:null}});
    const consentBundle=await nativeReq('synthetic-unrelated-doctor',200);
    assert.equal(consentBundle.total,1);
    await prisma.consent.update({where:{id:orderConsent.id},data:{state:'REVOKED',revokedAt:new Date()}});
    await nativeReq('synthetic-unrelated-doctor',403);
    await prisma.laboratoryResult.update({where:{orderId:ids.order},data:{status:'VALIDATED',releasedAt:null,releasedByProviderId:null}});
    const hidden=await nativeReq('synthetic-patient-fresh',200);
    assert.equal(hidden.total,0);
    await prisma.laboratoryResult.update({where:{orderId:ids.order},data:{status:'RELEASED',releasedAt:new Date(),releasedByProviderId:ids.authorProvider}});
    const newlyReleased=await nativeReq('synthetic-patient-fresh',200);
    assert.equal(newlyReleased.total,1);
    console.log('CANONICAL_FHIR_NATIVE_SESSION_HTTP_TESTS_PASS',canonicalHttpChecks);
    passed+=canonicalHttpChecks;
  } finally {
    await canonicalApp.close();
  }

  // Real refresh rotation: exactly one of two concurrent uses can succeed.
  // This is backed by AuthSession.updateMany CAS in PostgreSQL transactions.
  const rotateLogin=await auth.login(ids.patientUser+'@carepoint.test',patientPass);
  assert.equal(typeof rotateLogin.refreshToken,'string');
  const competing=await Promise.allSettled([
    auth.refresh(rotateLogin.refreshToken),
    auth.refresh(rotateLogin.refreshToken),
  ]);
  const rotated=competing.filter(x=>x.status==='fulfilled');
  const rejected=competing.filter(x=>x.status==='rejected');
  assert.equal(rotated.length,1,'Exactly one refresh succeeds under concurrency');
  assert.equal(rejected.length,1,'Concurrent replay must be denied');
  assert.equal(rejected[0].reason?.getStatus?.(),401,'Replay must receive HTTP 401');
  passed++;
  console.log('PERSISTENT_AUTH_CONCURRENT_REFRESH_SINGLE_SUCCESS_PASS');
  const expiredAccess=await Promise.allSettled([auth.validateAccessToken(rotateLogin.accessToken)]);
  assert.equal(expiredAccess[0].status,'rejected');
  assert.equal(expiredAccess[0].reason?.getStatus?.(),401);
  const refreshedPrincipal=await auth.validateAccessToken(rotated[0].value.accessToken);
  assert.equal(refreshedPrincipal.accountId,ids.patientUser);
  const newSession=await prisma.authSession.findUnique({where:{id:rotated[0].value.sessionId}});
  assert.ok(newSession && !newSession.revokedAt);
  passed++;
  console.log('PERSISTENT_AUTH_ROTATED_ACCESS_REPLACEMENT_PASS');

  // Real candidate envelope encryption + clinical HMAC + real Prisma rows.
  // The only remaining mock here is non-sensitive notification outbox delivery.
  const securityPackage=loadSource('../../../packages/security/src/index.ts',{});
  const isolatedKeys={
    ORDER_KEY_PROVIDER:'local',
    ORDER_SIGNING_PROVIDER:'local',
    ORDER_ENVELOPE_KEY_BASE64:randomBytes(32).toString('base64'),
    ORDER_ENVELOPE_KEY_ID:'synthetic-g10-kek',
    ORDER_SIGNING_SECRET_BASE64:randomBytes(48).toString('base64'),
    ORDER_SIGNING_KEY_ID:'synthetic-g10-mac',
  };
  for(const [key,value] of Object.entries(isolatedKeys))process.env[key]=value;
  const liveEnvelope=loadSource('../src/modules/orders/orders-envelope.service.ts',{
    '@nestjs/common':nest,'@carepoint/security':securityPackage,
    '../../infrastructure/release/private-pilot-infrastructure-profile':{
      localSyntheticPilotProvidersAllowed:()=>false,
    },
    '../../infrastructure/security/aws-kms-key-provider':{AwsKmsKeyProvider:class {constructor(){throw Error('Cloud KMS is excluded from lab')}}},
  }).OrdersEnvelopeService;
  const liveAttestation=loadSource('../src/modules/orders/orders-attestation.service.ts',{
    '@nestjs/common':nest,'node:crypto':nestRequire('node:crypto'),
    '@aws-sdk/client-kms':{
      GenerateMacCommand:class {},VerifyMacCommand:class {},KMSClient:class {constructor(){throw Error('Cloud KMS is excluded from lab')}},
    },
    '../../infrastructure/release/private-pilot-infrastructure-profile':{
      localSyntheticPilotProvidersAllowed:()=>false,
    },
  }).OrdersAttestationService;
  // Use the actual durable notification service and real PostgreSQL outbox;
  // external gateways remain disabled because clinical PHI must not leave lab.
  const OutboxStore=loadSource('../src/modules/communications/notification-outbox-store.service.ts',{
    '@nestjs/common':nest,
    '../../infrastructure/prisma/prisma.module':{PrismaService:class PrismaService {}},
  }).NotificationOutboxStoreService;
  const NotificationWorker=loadSource('../src/modules/communications/notification-outbox-worker.service.ts',{
    '@nestjs/common':nest,'node:crypto':nestRequire('node:crypto'),
    '../../infrastructure/audit/audit.service':{DatabaseAuditService:auditModule.DatabaseAuditService},
    './notification-outbox-store.service':{NotificationOutboxStoreService:OutboxStore},
    './notification-gateway.service':{NotificationGatewayService:class NotificationGatewayService {}},
  }).NotificationOutboxWorkerService;
  const NotificationService=loadSource('../src/modules/communications/notifications.service.ts',{
    '@nestjs/common':nest,
    '../../infrastructure/prisma/prisma.module':{PrismaService:class PrismaService {}},
    '../../infrastructure/audit/audit.service':{DatabaseAuditService:auditModule.DatabaseAuditService},
    './notification-outbox-worker.service':{NotificationOutboxWorkerService:NotificationWorker},
  }).NotificationsService;
  const store=new OutboxStore(prisma);
  const worker=new NotificationWorker(store,{
    assertProductionReady:()=>{},
    send:async()=>{throw Error('External network delivery is forbidden in synthetic lab');},
  },audit);
  const notifications=new NotificationService(prisma,audit,{wake:()=>{}});
  const actualCryptoOrders=new OrdersService(prisma,audit,new liveEnvelope(),new liveAttestation(),notifications);
  let cryptoChecks=0;
  const created=await actualCryptoOrders.createOrder(writer,ids.appointment,'LABORATORY',{
    idempotencyKey:stamp+'-encrypted-lab-order',tests:[{display:'Synthetic clinical study'}],
    priority:'ROUTINE',
  });
  cryptoOrderIds.push(created.id);
  assert.equal(created.accessBasis,'OWN_AUTHORSHIP');
  assert.equal(created.data.tests[0].display,'Synthetic clinical study');cryptoChecks++;
  const encryptedDB=await prisma.clinicalOrder.findUnique({where:{id:created.id}});
  assert.equal(encryptedDB.signatureAlgorithm,'HMAC-SHA256');
  assert.equal(encryptedDB.algorithm,'AES-256-GCM');
  assert.equal(encryptedDB.ciphertext.includes('Synthetic clinical study'),false);cryptoChecks++;
  const truePatient={accountId:ids.patientUser,role:'PATIENT',sessionId:patientLogin.sessionId};
  const beforeResult=await actualCryptoOrders.getOrder(truePatient,created.id);
  assert.equal(beforeResult.labResult,null);cryptoChecks++;
  // Database tampering must fail the authentic signed order digest.
  await prisma.clinicalOrder.update({where:{id:created.id},data:{ciphertext:'synthetic-tampered-ciphertext'}});
  await assert.rejects(actualCryptoOrders.getOrder(writer,created.id),e=>e.getStatus?.()===409);
  await prisma.clinicalOrder.update({where:{id:created.id},data:{ciphertext:encryptedDB.ciphertext}});
  assert.equal((await actualCryptoOrders.getOrder(writer,created.id)).id,created.id);cryptoChecks++;
  await actualCryptoOrders.enterLabResult(writer,created.id,sample);
  const enteredRow=await prisma.laboratoryResult.findUnique({where:{orderId:created.id}});
  assert.equal(enteredRow.algorithm,'AES-256-GCM');
  assert.equal(enteredRow.ciphertext.includes('Synthetic hemoglobin'),false);
  assert.equal(enteredRow.status,'ENTERED');cryptoChecks++;
  const validatedOrder=await actualCryptoOrders.validateLabResult(writer,created.id);
  assert.equal(validatedOrder.labResult.status,'VALIDATED');
  const validatedRow=await prisma.laboratoryResult.findUnique({where:{orderId:created.id}});
  assert.equal(validatedRow.validationAlgorithm,'HMAC-SHA256');
  assert.match(validatedRow.validationSignature,/^[A-Za-z0-9_-]{40,}$/);cryptoChecks++;
  await prisma.laboratoryResult.update({where:{orderId:created.id},data:{validationSignature:'altered-signature'}});
  await assert.rejects(actualCryptoOrders.getOrder(writer,created.id),e=>e.getStatus?.()===409);
  await prisma.laboratoryResult.update({where:{orderId:created.id},data:{validationSignature:validatedRow.validationSignature}});
  assert.equal((await actualCryptoOrders.getOrder(writer,created.id)).labResult.status,'VALIDATED');cryptoChecks++;
  const beforePublish=await new fhirClinical(prisma,audit,{},actualCryptoOrders)
    .labObservationsForServiceRequest(truePatient,'ServiceRequest/'+created.id);
  assert.equal(beforePublish.total,0);cryptoChecks++;
  const verifiedRealReleased=await actualCryptoOrders.releaseLabResult(writer,created.id);
  assert.equal(verifiedRealReleased.labResult.status,'RELEASED');
  assert.equal((await prisma.clinicalOrder.findUnique({where:{id:created.id}})).status,'FULFILLED');cryptoChecks++;
  const afterPublish=await new fhirClinical(prisma,audit,{},actualCryptoOrders)
    .labObservationsForServiceRequest(truePatient,'ServiceRequest/'+created.id);
  assert.equal(afterPublish.total,1);
  assert.equal(afterPublish.entry[0].resource.valueQuantity.value,14.2);cryptoChecks++;
  const emitted=await prisma.auditEvent.count({where:{objectId:created.id,action:'CLINICAL_ORDER_SIGNED'}});
  assert.equal(emitted,1);
  console.log('CLINICAL_REAL_AES_HMAC_POSTGRES_INTEGRATION_PASS',cryptoChecks);
  passed+=cryptoChecks;

  // Real notification event, per-channel delivery, lease claiming and
  // internal delivery execution. No external adapter or patient message.
  let notificationChecks=0;
  const note=await prisma.notificationEvent.findUnique({
    where:{dedupeKey:ids.patientUser+':clinical:'+created.id+':lab-result-released'},
    include:{deliveries:true},
  });
  assert.equal(note?.accountId,ids.patientUser);
  assert.equal(note?.type,'CLINICAL_UPDATE');notificationChecks++;
  assert.equal(note?.safeTitleKey,'notification.clinical.lab-result.title');
  assert.equal(note?.safeBodyKey,'notification.clinical.lab-result.body');
  assert.equal(note?.entityId,created.id);notificationChecks++;
  assert.equal(note.deliveries.length,4);
  assert.deepEqual(note.deliveries.map(x=>x.channel).sort(),['EMAIL','IN_APP','PUSH','SMS']);notificationChecks++;
  const bindings=await prisma.notificationEventTemplateBinding.findUnique({where:{notificationId:note.id}});
  assert.ok(bindings && bindings.titleKey===note.safeTitleKey && bindings.bodyKey===note.safeBodyKey);notificationChecks++;
  assert.equal(note.deliveries.every(x=>x.status==='PENDING'),true);notificationChecks++;
  const run=await worker.runOnce();
  assert.deepEqual(run,{claimed:4,sent:1,skipped:3,requeued:0,failed:0});notificationChecks++;
  const deliveries=await prisma.notificationDelivery.findMany({where:{notificationId:note.id}});
  assert.equal(deliveries.find(x=>x.channel==='IN_APP')?.status,'SENT');
  assert.equal(deliveries.filter(x=>x.status==='SKIPPED').length,3);notificationChecks++;
  assert.equal(deliveries.every(x=>x.attemptCount===1 && x.leaseOwner===null),true);notificationChecks++;
  const secondRun=await worker.runOnce();
  assert.equal(secondRun.claimed,0);
  assert.equal(await prisma.notificationDelivery.count({where:{notificationId:note.id}}),4);notificationChecks++;
  await assert.rejects(actualCryptoOrders.releaseLabResult(writer,created.id),e=>e.getStatus?.()===409);
  assert.equal(await prisma.notificationEvent.count({where:{dedupeKey:note.dedupeKey}}),1);notificationChecks++;
  console.log('CLINICAL_NOTIFICATION_REAL_POSTGRES_OUTBOX_PASS',notificationChecks);
  passed+=notificationChecks;

  console.log('LAB_DELEGATION_NEST_HTTP_TOTAL_PASS',httpChecks);
  console.log('LAB_DELEGATION_INTEGRATION_TOTAL_PASS',passed);
  console.log('LAB_INTEGRATION_TOTAL_PASS',passed);
}finally{
  // Database-level provenance triggers are immutable, and deleting a User
  // would cascade into forbidden notification-binding deletion. Never bypass
  // the trigger; tear down the entire isolated rootless PG container instead.
  await prisma.$disconnect();
  console.log('IMMUTABLE_SYNTHETIC_EVIDENCE_REQUIRES_EPHEMERAL_DB_TEARDOWN');
}
