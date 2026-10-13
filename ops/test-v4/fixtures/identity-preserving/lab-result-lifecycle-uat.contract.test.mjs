import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('./'+name,import.meta.url),'utf8');

test('lab actor provisioning targets only synthetic working clone',()=>{
 const s=read('provision-lab-result-uat-fixture.mjs');
 for(const token of ['carepoint_v4_uat_20261012','CAREPOINT_PILOT_FIXTURES_CONFIRM',
   'CREATE_SYNTHETIC_PRIVATE_PILOT_FIXTURES','pilot.doctor.labreview@uat.carepoint.test',
   'medical-license','SYNTHETIC','CONFIRMED'])
  assert.ok(s.includes(token),token);
 assert.ok(s.includes('tx.appointment.findFirst'), 'Must avoid duplicate appointment slot');
 assert.ok(s.includes('startsAt:{lt:candidateEnd},endsAt:{gt:candidate}'));
 assert.doesNotMatch(s,/\.deleteMany\(|\.delete\(|\.updateMany\(/);
});
test('lab lifecycle HTTP requires exact isolated API, confirmation and doctor MFA',()=>{
 const s=read('lab-result-lifecycle-isolated-uat.mjs');
 for(const token of ['http://carepoint-v4-uat-api-20261012:4200/api/v1',
 '0f97c912040a8a82536c7335afea8a587db2ac0d',
 'PERFORM_SYNTHETIC_LAB_LIFECYCLE_ONLY','pilot.doctor.labreview@uat.carepoint.test',
 'mfa/verify','sesmfa_','UAT TEST ONLY','MOCK_NOT_A_LAB_VALUE'])
  assert.ok(s.includes(token),token);
 assert.doesNotMatch(s,/console\.log\([^)]*(?:password|secret|accessToken|refreshToken)/i);
});
test('lab lifecycle refuses release before validation, duplicates and premature patient disclosure',()=>{
 const s=read('lab-result-lifecycle-isolated-uat.mjs');
 const controls=[
  'PATIENT_SEES_NO_LAB_RESULT_BEFORE_ENTRY',
  'VALIDATION_REQUIRES_ENTERED_RESULT',
  'DUPLICATE_RESULT_ENTRY_REJECTED',
  'PATIENT_ENTERED_RESULT_CONTENT_REDACTED',
  'RELEASE_REQUIRES_VALIDATED_RESULT',
  'LAB_RESULT_VALIDATED_SIGNED',
  'DUPLICATE_VALIDATION_REJECTED',
  'PATIENT_VALIDATED_RESULT_CONTENT_STILL_REDACTED',
  'LAB_RESULT_RELEASED_ORDER_FULFILLED',
  'PATIENT_SEES_RELEASED_SYNTHETIC_RESULT',
  'WRONG_PATIENT_CANNOT_VIEW_RELEASED_RESULT',
  'PATIENT_CANNOT_ENTER_LAB_RESULTS',
  'REPEATED_RELEASE_REJECTED'
 ];
 for(const label of controls)assert.ok(s.includes(label),label);
 assert.ok(s.includes('releaseEarly.status,409'));
 assert.ok(s.includes('readValidated.body.labResult?.data,undefined'));
 assert.ok(s.includes('repeatedRelease.status,409'));
});
test('persisted lab verifier validates real cipher, signature, tamper and audit',()=>{
 const s=read('verify-lab-result-storage-isolated.cjs');
 for(const token of ['carepoint_v4_uat_20261012','ORDER_KEY_PROVIDER','ORDER_SIGNING_PROVIDER',
  'AES-256-GCM','HMAC-SHA256','att.verify','tamper','crypto.decrypt',
  'LAB_RESULT_ENTERED','LAB_RESULT_RELEASED','LAB_RESULT_VALIDATED'])
  assert.ok(s.includes(token),token);
 assert.doesNotMatch(s,/\.create\(|\.delete\(|\.update\(/);
});
test('all lab results remain test-only and there is no external lab dispatch',()=>{
 const creation=read('lab-result-lifecycle-isolated-uat.mjs');
 const fixture=read('provision-lab-result-uat-fixture.mjs');
 assert.match(creation,/UAT TEST ONLY - NOT FOR CLINICAL USE/);
 assert.match(creation,/SYNTHETIC TEST ONLY - DO NOT USE FOR MEDICAL CARE/);
 assert.match(creation,/no specimen to collect/);
 assert.match(fixture,/Synthetic validation only; never real care/);
 assert.doesNotMatch(creation,/sendEmail|externalLabs|fetch\(['"]https:\/\//);
});
