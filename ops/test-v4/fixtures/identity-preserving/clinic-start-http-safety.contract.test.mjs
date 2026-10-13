import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=(file)=>readFileSync(new URL('./'+file,import.meta.url),'utf8');

test('fixture is one-shot and isolated to synthetic UAT database',()=>{
 const s=read('provision-clinic-start-uat-fixture.mjs');
 for(const key of [
  'carepoint_v4_uat_20261012','CREATE_SYNTHETIC_PRIVATE_PILOT_FIXTURES',
  'uat.carepoint.test','pilot.doctor.clinicstart@uat.carepoint.test',
  'pilot.patient.b@uat.carepoint.test','Refuse to regenerate enrolled test doctor',
  'Refuse duplicate synthetic test visit'])
  assert.ok(s.includes(key),key);
 assert.ok(s.includes('db.$transaction('));
 assert.doesNotMatch(s,/\.delete\(|\.deleteMany\(|\.updateMany\(/);
});
test('fixture uses database-generated invoice and snapshot, never duplicates or fabricates receipts',()=>{
 const s=read('provision-clinic-start-uat-fixture.mjs');
 for(const key of ['serviceModality.update','tx.appointment.create','tx.pricingSnapshot.findUnique',
 'tx.invoice.findUnique',"[paidKey,0,true]","[unpaidKey,2500,false]"])
  assert.ok(s.includes(key),key);
 assert.doesNotMatch(s,/tx\.pricingSnapshot\.create|tx\.invoice\.create|tx\.paymentReceipt\.create/);
});
test('HTTP one-shot runner locks onto exact internal API, SHA and DB',()=>{
 const s=read('clinic-start-isolated-http-uat.mjs');
 for(const key of ['carepoint_v4_uat_20261012','CAREPOINT_UAT_API_BASE',
  'CAREPOINT_UAT_EXPECTED_SHA','CAREPOINT_UAT_CLINIC_CONFIRM',
  'RUN_AUTHENTICATED_SYNTHETIC_CLINIC_START_ONLY',
  '0456e83e5caf784e978569734b090c3f5acde0d4',
  'carepoint-v4-uat-api-clinic-0456e83e-20261013:4200',
  "existing,0"])
  assert.ok(s.includes(key),key);
 assert.doesNotMatch(s,/https:\/\//);
});
test('one-shot runner requires professional MFA and denies unauthorized access',()=>{
 const s=read('clinic-start-isolated-http-uat.mjs');
 for(const key of ['mfa/enrollment/start','mfa/verify','sesmfa_',
 'ANONYMOUS_CLINIC_START_DENIED','PATIENT_CANNOT_START_CLINIC',
 'OTHER_PATIENT_CANNOT_VIEW_SYNTHETIC_ENCOUNTER',
 'PATIENT_PAYMENT_PENDING'])assert.ok(s.includes(key),key);
});
test('one-shot runner checks accounting snapshots, clinic start, idempotency and persistence',()=>{
 const s=read('clinic-start-isolated-http-uat.mjs');
 for(const key of ['CLINICAL_RECORD_REJECTED_BEFORE_AUDITED_START',
 'UNPAID_CLINIC_START_BLOCKED','UNPAID_CLINICAL_RECORD_BLOCKED',
 'PAID_ZERO_CHARGE_CLINIC_START_AUDITED','REPEATED_START_IDEMPOTENT',
 'PARALLEL_IDEMPOTENT_RETRIES_AFTER_START',
 'CLINICAL_RECORD_ALLOWED_AFTER_CLEARANCE_AND_START',
 'PERSISTED_AUDIT_ONE_START_AND_NONE_FOR_UNPAID',
 'PERSISTED_UNPAID_ENCOUNTER_HAS_NO_CLINICAL_WRITES'])assert.ok(s.includes(key),key);
 assert.match(s,/assert\.equal\(existing,0/);
});
test('no secrets or synthetic identities emitted from runner',()=>{
 const s=read('clinic-start-isolated-http-uat.mjs');
 assert.doesNotMatch(s,/console\.log\([^\n]*(password|accessToken|secret|challengeId)/i);
 assert.doesNotMatch(s,/console\.error\([^\n]*(password|accessToken|secret|challengeId)/i);
 assert.doesNotMatch(s,/\.deleteMany\(|\.delete\(|\.updateMany\(/);
});
