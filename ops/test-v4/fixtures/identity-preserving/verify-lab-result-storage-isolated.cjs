const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OrdersAttestationService}=require('./dist/modules/orders/orders-attestation.service.js');
const {OrdersEnvelopeService}=require('./dist/modules/orders/orders-envelope.service.js');
const env=process.env;
assert.equal(new URL(env.DATABASE_URL||'postgresql://x:x@localhost/denied').pathname.slice(1),
 'carepoint_v4_uat_20261012');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PRIVATE_PILOT_DATA_MODE,'synthetic-only');
assert.equal(env.ORDER_KEY_PROVIDER,'local');
assert.equal(env.ORDER_SIGNING_PROVIDER,'local');
const prisma=new PrismaClient();
(async()=>{
 const order=await prisma.clinicalOrder.findFirst({
  where:{idempotencyKey:'uat-lab-lifecycle-order-20261013'},
  include:{labResult:true}
 });
 assert.ok(order);
 assert.equal(order.type,'LABORATORY');
 assert.equal(order.status,'FULFILLED');
 assert.equal(order.signatureAlgorithm,'HMAC-SHA256');
 const r=order.labResult;
 assert.ok(r);
 assert.equal(r.status,'RELEASED');
 assert.equal(r.algorithm,'AES-256-GCM');
 assert.equal(r.validationAlgorithm,'HMAC-SHA256');
 assert.ok(r.enteredByProviderId && r.validatedByProviderId && r.releasedByProviderId);
 assert.equal(r.validatedByProviderId,order.providerId);
 assert.equal(r.releasedByProviderId,order.providerId);
 assert.ok(r.validatedAt instanceof Date && r.releasedAt instanceof Date);
 assert.ok(r.ciphertext&&r.wrappedKey&&r.iv);
 assert.ok(!r.ciphertext.includes('MOCK_NOT_A_LAB_VALUE'));
 const envelope={
  version:1,algorithm:'AES-256-GCM',keyId:r.keyId,
  wrappedKey:r.wrappedKey,iv:r.iv,ciphertext:r.ciphertext
 };
 const message={orderId:order.id,envelope};
 const att=new OrdersAttestationService();
 const proof={
  payloadDigest:r.validationDigest,signature:r.validationSignature,
  signedAt:r.validatedAt,keyId:r.validationKeyId,algorithm:r.validationAlgorithm
 };
 assert.equal(await att.verify(message,proof),true);
 assert.equal(await att.verify({...message,orderId:order.id+'-tamper'},proof),false);
 console.log('PASS LAB_VALIDATED_ATTESTATION_AND_TAMPER_REJECTION');

 const crypto=new OrdersEnvelopeService();
 const data=await crypto.decrypt(envelope);
 assert.equal(data.observations?.[0]?.value,'MOCK_NOT_A_LAB_VALUE');
 assert.match(data.conclusion??'',/SYNTHETIC TEST ONLY/);
 console.log('PASS LAB_ENCRYPTED_PAYLOAD_DECRYPTED_PRIVATELY');

 const audits=await prisma.auditEvent.findMany({
  where:{objectType:'LABORATORY_RESULT',objectId:r.id},
  select:{action:true}
 });
 assert.deepEqual(audits.map(a=>a.action).sort(),[
  'LAB_RESULT_ENTERED','LAB_RESULT_RELEASED','LAB_RESULT_VALIDATED'
 ]);
 console.log('PASS LAB_RESULT_ALL_THREE_AUDITED_TRANSITIONS');
 console.log('RESULT PERSISTED_LAB_LIFECYCLE 3/3 PASS; NO_SECRETS_EXPORTED');
})().catch(e=>{
 console.error('FAIL PERSISTED_LAB_LIFECYCLE:',String(e.message).slice(0,150));
 process.exitCode=1;
}).finally(()=>prisma.$disconnect());
