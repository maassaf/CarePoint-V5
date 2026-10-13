import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const script=readFileSync(new URL('./mfa-professional-isolated-uat.mjs',import.meta.url),'utf8');
test('MFA UAT is restricted to the isolated API, fixed release and test identity',()=>{
  assert.match(script,/http:\/\/carepoint-v4-uat-api-20261012:4200\/api\/v1/);
  assert.match(script,/0f97c912040a8a82536c7335afea8a587db2ac0d/);
  assert.match(script,/CAREPOINT_UAT_MFA_CONFIRM/);
  assert.match(script,/ENROLL_SYNTHETIC_PILOT_ACTORS_ONLY/);
  assert.match(script,/CAREPOINT_UAT_MFA_DOCTOR_ALIAS/);
  assert.match(script,/pilot\.doctor\.b/);
});
test('MFA runner uses external password and does not report secret values',()=>{
  assert.match(script,/env\.CAREPOINT_PILOT_FIXTURE_PASSWORD/);
  assert.match(script,/totpCode\(start\.body\.secret\)/);
  assert.match(script,/challengeId/);
  assert.match(script,/CHALLENGE_REPLAY_DENIED/);
  assert.doesNotMatch(script,/console\.log\([^)]*(?:secret|password|accessToken|refreshToken)/i);
});
test('MFA runner enforces clinical and role authorization',()=>{
  assert.match(script,/AUTHORIZED_DOCTOR_PREVISIT_READINESS/);
  assert.match(script,/DOCTOR_CANNOT_READ_OTHER_ACCOUNTS/);
  assert.match(script,/DOCTOR_CANNOT_IMPERSONATE_PATIENT/);
  assert.match(script,/assert\.equal\(owned\.status,200/);
});
