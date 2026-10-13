const assert=require('node:assert/strict');
const {PrismaClient}=require('@prisma/client');
const {OrdersAttestationService}=require('./dist/modules/orders/orders-attestation.service.js');
const {OrdersEnvelopeService}=require('./dist/modules/orders/orders-envelope.service.js');
const env=process.env;
assert.equal(new URL(env.DATABASE_URL||'postgresql://x:x@localhost/denied').pathname.slice(1),
  'carepoint_v4_uat_20261012','Refuse non-working clone');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PRIVATE_PILOT_DATA_MODE,'synthetic-only');
assert.equal(env.ORDER_KEY_PROVIDER,'local');
assert.equal(env.ORDER_SIGNING_PROVIDER,'local');
const prisma=new PrismaClient();
(async()=>{
 const rows=await prisma.clinicalOrder.findMany({
   where:{idempotencyKey:{startsWith:'uat-signed-'}},
 });
 assert.equal(rows.length,2,'Exactly two signed synthetic test orders expected');
 const attestation=new OrdersAttestationService();
 const encryptedService=new OrdersEnvelopeService();
 const types=new Set();
 for(const item of rows){
   assert.equal(item.status,'SIGNED');
   assert.ok(item.signedAt instanceof Date);
   assert.equal(item.signatureAlgorithm,'HMAC-SHA256');
   assert.equal(item.algorithm,'AES-256-GCM');
   assert.ok(item.ciphertext&&item.wrappedKey&&item.iv);
   assert.ok(!item.ciphertext.includes('UAT TEST ONLY'));
   const envelope={version:1,algorithm:'AES-256-GCM',keyId:item.keyId,
     wrappedKey:item.wrappedKey,iv:item.iv,ciphertext:item.ciphertext};
   const message={type:item.type,patientId:item.patientId,providerId:item.providerId,
     encounterRef:item.encounterRef,envelope};
   const proof={payloadDigest:item.payloadDigest,signature:item.signature,
     signedAt:item.signedAt,keyId:item.signatureKeyId,algorithm:item.signatureAlgorithm};
   assert.equal(await attestation.verify(message,proof),true,'Valid clinical signature');
   assert.equal(await attestation.verify({...message,encounterRef:message.encounterRef+'-TAMPERED'},proof),false,
     'Attestation must reject encounter substitution');
   const decrypted=await encryptedService.decrypt(envelope);
   assert.ok(JSON.stringify(decrypted).includes('UAT TEST ONLY'));
   assert.ok(!JSON.stringify(decrypted).includes('real patient'));
   types.add(item.type);
   console.log('PASS',item.type,'ENCRYPTION_SIGNATURE_AND_TAMPER_DENIAL');
 }
 assert.deepEqual([...types].sort(),['LABORATORY','PRESCRIPTION']);
 const audits=await prisma.auditEvent.count({
   where:{action:'CLINICAL_ORDER_SIGNED',objectId:{in:rows.map(row=>row.id)}},
 });
 assert.equal(audits,2,'Both signed orders must be audited');
 console.log('RESULT STORED_SYNTHETIC_CLINICAL_ORDERS 2/2 PASS; AUDIT 2/2');
})().catch(e=>{
 console.error('FAIL STORED_SYNTHETIC_CLINICAL_ORDERS:',String(e.message).slice(0,140));
 process.exitCode=1;
}).finally(()=>prisma.$disconnect());
