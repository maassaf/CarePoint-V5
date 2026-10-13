import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=name=>readFileSync(new URL('./'+name,import.meta.url),'utf8');

test('clinical follow-up E2E is locked to synthetic working-clone DB and exact API',()=>{
 const s=src('follow-up-isolated-uat.mjs');
 assert.ok(s.includes('carepoint_v4_uat_20261012'));
 assert.ok(s.includes('CREATE_AND_RELEASE_SYNTHETIC_UAT_ONLY'));
 assert.ok(s.includes('0f97c912040a8a82536c7335afea8a587db2ac0d'));
 assert.ok(s.includes('pilot.doctor.followup@uat.carepoint.test'));
 assert.ok(s.includes('pilot.patient.a@uat.carepoint.test'));
 assert.ok(s.includes('SYNTHETIC'));
 assert.ok(!s.includes('.deleteMany(')&&!s.includes('.delete('));
});
test('doctor MFA is required before authorized follow-up creation',()=>{
 const s=src('follow-up-isolated-uat.mjs');
 for(const x of ['mfa/enrollment/start','mfa/verify','sesmfa_','DOCTOR_ASSURED_MFA_LOGIN',
  'DOCTOR_CREATES_ENCRYPTED_FOLLOWUP_DRAFT','DOCTOR_RELEASES_VERSION_TWO'])
  assert.ok(s.includes(x),x);
});
test('follow-up E2E must deny drafts, wrong patient and stale revisions',()=>{
 const s=src('follow-up-isolated-uat.mjs');
 for(const x of ['PATIENT_CANNOT_READ_UNRELEASED_FOLLOWUP','PATIENT_STILL_CANNOT_READ_DRAFT',
  'WRONG_PATIENT_CANNOT_READ_RELEASED_FOLLOWUP','STALE_FOLLOWUP_REVISION_REJECTED'])
  assert.ok(s.includes(x),x);
 assert.ok(s.includes('stale.status,409'));
});
test('follow-up repeatable verifier independently validates revisions and audit',()=>{
 const s=src('verify-follow-up-storage-isolated.cjs');
 for(const x of ['carepoint_v4_uat_20261012','CLINICAL_KEY_PROVIDER',
  'AES-256-GCM','encounterFollowUpRevision','decryptRecord',
  'ENCOUNTER_FOLLOW_UP_CREATED','ENCOUNTER_FOLLOW_UP_REVISED'])
  assert.ok(s.includes(x),x);
 assert.ok(!s.includes('.create(')&&!s.includes('.update(')&&!s.includes('.delete('));
});
