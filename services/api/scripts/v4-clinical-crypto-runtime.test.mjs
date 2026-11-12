// Synthetic local-key cryptographic acceptance; no database, cloud KMS or .env.
// Loads EXACT candidate TypeScript sources (not a potentially stale dist tree).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import vm from 'node:vm';
import test from 'node:test';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const source=(relative)=>fileURLToPath(new URL(relative,import.meta.url));
function loadCandidate(relative, deps={}) {
 const file=source(relative);
 const result=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
 assert.deepEqual((result.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
 const module={exports:{}};
 vm.runInThisContext(`(function(require,module,exports){\n${result.outputText}\n})`,{filename:file})(
  name=>{if(!Object.hasOwn(deps,name))throw Error('Unexpected crypto import '+name);return deps[name];},module,module.exports);
 return module.exports;
}
const common={Injectable:()=>klass=>klass,InternalServerErrorException:class extends Error {getStatus(){return 500;}}};
const security=loadCandidate('../../../packages/security/src/index.ts');
const profile={localSyntheticPilotProvidersAllowed:()=>false};
const {OrdersEnvelopeService}=loadCandidate('../src/modules/orders/orders-envelope.service.ts',{
 '@nestjs/common':common,'@carepoint/security':security,
 '../../infrastructure/release/private-pilot-infrastructure-profile':profile,
 '../../infrastructure/security/aws-kms-key-provider':{AwsKmsKeyProvider:class {constructor(){throw Error('Unexpected production KMS');}}},
});
const {OrdersAttestationService}=loadCandidate('../src/modules/orders/orders-attestation.service.ts',{
 '@nestjs/common':common,'@aws-sdk/client-kms':{
  GenerateMacCommand:class {},KMSClient:class {constructor(){throw Error('Unexpected production KMS');}},VerifyMacCommand:class {},
 },'node:crypto':require('node:crypto'),
 '../../infrastructure/release/private-pilot-infrastructure-profile':profile,
});
const config={NODE_ENV:'development',ORDER_KEY_PROVIDER:'local',ORDER_SIGNING_PROVIDER:'local',
 ORDER_ENVELOPE_KEY_BASE64:randomBytes(32).toString('base64'),
 ORDER_ENVELOPE_KEY_ID:'synthetic-isolated-kek',
 ORDER_SIGNING_SECRET_BASE64:randomBytes(48).toString('base64'),
 ORDER_SIGNING_KEY_ID:'synthetic-isolated-hmac'};
for (const [k,v] of Object.entries(config)) process.env[k]=v;
const env=new OrdersEnvelopeService();
const attest=new OrdersAttestationService();
const payload={schemaVersion:1,type:'LABORATORY',tests:[{display:'synthetic-Utf8-血液-تحليل',code:'123-4'}],priority:'ROUTINE'};
let ciphertext, signed;

test('AES-256-GCM envelope roundtrip preserves synthetic Unicode clinical data',async()=>{
 ciphertext=await env.encrypt(payload);
 assert.equal(ciphertext.version,1);assert.equal(ciphertext.algorithm,'AES-256-GCM');
 assert.deepEqual(await env.decrypt(ciphertext),payload);
});
test('AES-256-GCM random data keys and nonce produce distinct ciphertext',async()=>{
 const second=await env.encrypt(payload);
 assert.notEqual(ciphertext.iv,second.iv);assert.notEqual(ciphertext.wrappedKey,second.wrappedKey);
 assert.notEqual(ciphertext.ciphertext,second.ciphertext);
});
test('Plaintext clinical identifiers are not embedded in ciphertext',()=>{
 assert.equal(JSON.stringify(ciphertext).includes('synthetic-Utf8'),false);
});
test('GCM rejects tampered ciphertext bytes',async()=>{
 const corrupted=Buffer.from(ciphertext.ciphertext,'base64');corrupted[corrupted.length-1]^=1;
 await assert.rejects(env.decrypt({...ciphertext,ciphertext:corrupted.toString('base64')}));
});
test('AES key-wrap rejects corrupted wrapped DEK',async()=>{
 const corrupted=Buffer.from(ciphertext.wrappedKey,'base64');corrupted[1]^=1;
 await assert.rejects(env.decrypt({...ciphertext,wrappedKey:corrupted.toString('base64')}));
});
test('Wrong local key id fails closed',async()=>{
 await assert.rejects(env.decrypt({...ciphertext,keyId:'unknown-key-id'}));
});
test('Unsupported envelope versions fail closed',async()=>{
 await assert.rejects(env.decrypt({...ciphertext,version:2}));
});
test('Clinical attestation uses current candidate HMAC implementation and verifies',async()=>{
 signed=await attest.attest({patientId:'synthetic',encrypted:ciphertext});
 assert.equal(signed.algorithm,'HMAC-SHA256');
 assert.equal(await attest.verify({patientId:'synthetic',encrypted:ciphertext},signed),true);
});
test('Clinical HMAC detects altered patient reference',async()=>{
 assert.equal(await attest.verify({patientId:'different',encrypted:ciphertext},signed),false);
});
test('Clinical HMAC detects altered signature',async()=>{
 assert.equal(await attest.verify({patientId:'synthetic',encrypted:ciphertext},{...signed,signature:'tampered-signature'}),false);
});
test('Clinical HMAC detects altered signing date',async()=>{
 assert.equal(await attest.verify({patientId:'synthetic',encrypted:ciphertext},{...signed,signedAt:new Date(signed.signedAt.getTime()+1000)}),false);
});
test('Clinical HMAC detects altered digest',async()=>{
 assert.equal(await attest.verify({patientId:'synthetic',encrypted:ciphertext},{...signed,payloadDigest:'0'.repeat(64)}),false);
});
test('Rotating local test signing secret invalidates previous signature',async()=>{
 const before=process.env.ORDER_SIGNING_SECRET_BASE64;
 process.env.ORDER_SIGNING_SECRET_BASE64=randomBytes(48).toString('base64');
 try { assert.equal(await attest.verify({patientId:'synthetic',encrypted:ciphertext},signed),false); }
 finally {process.env.ORDER_SIGNING_SECRET_BASE64=before;}
});
test('Production configuration forbids local order key and signature providers',async()=>{
 const before=process.env.NODE_ENV;
 process.env.NODE_ENV='production';
 try {
  // A production process bootstraps a fresh service, not an already cached
  // development-only key provider from another NODE_ENV in the same process.
  await assert.rejects(new OrdersEnvelopeService().encrypt(payload),/forbidden/i);
  await assert.rejects(new OrdersAttestationService().attest({patientId:'synthetic'}),/forbidden/i);
 }finally{process.env.NODE_ENV=before;}
});
