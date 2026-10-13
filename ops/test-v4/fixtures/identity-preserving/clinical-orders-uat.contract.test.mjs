import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(name)=>readFileSync(new URL('./'+name,import.meta.url),'utf8');
test('order UAT fixture creation is gated to working clone and synthetic-only pilot',()=>{
 const src=read('provision-signed-orders-uat-fixture.mjs');
 assert.match(src,/carepoint_v4_uat_20261012/);
 assert.match(src,/CREATE_SYNTHETIC_PRIVATE_PILOT_FIXTURES/);
 assert.match(src,/pilot\.doctor\.clinical@uat\.carepoint\.test/);
 assert.match(src,/medical-license/);
 assert.match(src,/SYNTHETIC/);
 assert.match(src,/CON(FIRMED|FIRMED')/);
 assert.doesNotMatch(src,/\.deleteMany\(|\.delete\(|\.updateMany\(/);
});
test('signed order UAT runner requires exact isolated SHA and MFA enrollment',()=>{
 const src=read('signed-clinical-orders-isolated-uat.mjs');
 assert.match(src,/0f97c912040a8a82536c7335afea8a587db2ac0d/);
 assert.match(src,/SIGN_SYNTHETIC_UAT_ONLY/);
 assert.match(src,/pilot\.doctor\.clinical@uat\.carepoint\.test/);
 assert.match(src,/mfa\/verify/);
 assert.match(src,/sesmfa_/);
 assert.match(src,/idempotencyKey/);
 assert.match(src,/UAT TEST ONLY/);
 assert.doesNotMatch(src,/console\.log\([^)]*(?:secret|password|accessToken)/i);
});
test('signed order HTTP test demands patient isolation and protected authorship',()=>{
 const src=read('signed-clinical-orders-isolated-uat.mjs');
 for(const label of [
  'CORRECT_PATIENT_SEES_TWO_SIGNED_ATTESTED_ORDERS',
  'OTHER_PATIENT_ORDER_LIST_ISOLATED',
  'CROSS_PATIENT_ORDER_READ_DENIED',
  'PATIENT_CANNOT_SIGN_MEDICAL_ORDERS',
  'SIGNED_PRESCRIPTION_IDEMPOTENT_RETRY',
  'SIGNED_LAB_ORDER_IDEMPOTENT_RETRY',
 ])assert.ok(src.includes(label),label);
});
test('stored evidence verifier checks actual encryption, attestation and tampering',()=>{
 const src=read('verify-signed-orders-storage-isolated.cjs');
 assert.match(src,/carepoint_v4_uat_20261012/);
 assert.match(src,/ORDER_KEY_PROVIDER.*local/);
 assert.match(src,/ORDER_SIGNING_PROVIDER.*local/);
 assert.match(src,/AES-256-GCM/);
 assert.match(src,/HMAC-SHA256/);
 assert.match(src,/attestation\.verify/);
 assert.match(src,/TAMPERED/);
 assert.match(src,/CLINICAL_ORDER_SIGNED/);
 assert.doesNotMatch(src,/\.create\(|\.update\(|\.delete\(/);
});
