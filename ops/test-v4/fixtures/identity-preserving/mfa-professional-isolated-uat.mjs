import assert from 'node:assert/strict';
import {totpCode} from '@carepoint/identity';

/** One-time enrollment of a never-before-enrolled test doctor on a private clone. */
const env=process.env;
const base='http://carepoint-v4-uat-api-20261012:4200/api/v1';
const sha='0f97c912040a8a82536c7335afea8a587db2ac0d';
assert.equal(env.CAREPOINT_UAT_API_BASE,base,'Only the private clone API is allowed');
assert.equal(env.CAREPOINT_UAT_EXPECTED_SHA,sha,'Source SHA mismatch');
assert.equal(env.CAREPOINT_UAT_MFA_CONFIRM,'ENROLL_SYNTHETIC_PILOT_ACTORS_ONLY');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD,'Missing dedicated synthetic UAT password');
assert.equal(env.CAREPOINT_UAT_MFA_DOCTOR_ALIAS,'pilot.doctor.b','Actor allowlist');
assert.match(env.CAREPOINT_UAT_MEDICAL_APPOINTMENT_ID??'',/^[A-Za-z0-9_-]{8,128}$/);

async function http(path,{method='GET',body,token}={}){
  const res=await fetch(base+path,{
    method,redirect:'manual',
    headers:{...(body?{'content-type':'application/json'}:{}),...(token?{authorization:'Bearer '+token}:{})},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8500),
  });
  return {status:res.status,body:await res.json().catch(()=>({}))};
}
let checks=0;
const pass=(label,status)=>{checks++;console.log('PASS',label,'HTTP',status);};
async function main(){
  const ready=await http('/health/ready');
  assert.equal(ready.status,200);
  assert.equal(ready.body.release?.sha,sha);
  assert.equal(ready.body.dependencies?.postgres,true);
  assert.equal(ready.body.dependencies?.redis,true);
  pass('ISOLATED_SHA_AND_DEPENDENCIES',200);

  const login=await http('/iam/login',{method:'POST',body:{
    email:'pilot.doctor.b@uat.carepoint.test',
    password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD
  }});
  assert.equal(login.status,201);
  assert.equal(login.body.requiresMfa,true);
  assert.ok(login.body.challengeId);
  assert.ok(!login.body.accessToken);
  pass('DOCTOR_MFA_REQUIRED_NO_PASSWORD_ONLY_TOKEN',login.status);
  const challengeId=login.body.challengeId;
  const start=await http('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId}});
  assert.equal(start.status,201);
  assert.match(start.body.secret??'',/^[A-Z2-7]{16,}$/);
  pass('DOCTOR_MFA_ENROLLMENT_STARTED',start.status);
  const result=await http('/iam/mfa/verify',{method:'POST',body:{challengeId,code:totpCode(start.body.secret)}});
  assert.equal(result.status,201);
  assert.ok(result.body.accessToken);
  assert.match(result.body.sessionId??'',/^sesmfa_/);
  pass('DOCTOR_MFA_VERIFIED_SESSION',result.status);
  const token=result.body.accessToken;
  const me=await http('/iam/accounts/me',{token});
  assert.equal(me.status,200);
  assert.equal(me.body.role,'DOCTOR');
  pass('DOCTOR_ROLE_SELF',me.status);
  const status=await http('/iam/mfa/status',{token});
  assert.equal(status.status,200);
  assert.equal(status.body.enabled,true);
  pass('DOCTOR_MFA_STATE_PERSISTED',status.status);
  const replay=await http('/iam/mfa/verify',{method:'POST',body:{challengeId,code:totpCode(start.body.secret)}});
  assert.ok([401,409].includes(replay.status));
  assert.ok(!replay.body.accessToken);
  pass('MFA_CHALLENGE_REPLAY_DENIED',replay.status);

  const clinic='/provider/appointments/'+env.CAREPOINT_UAT_MEDICAL_APPOINTMENT_ID+'/previsit-readiness';
  const owned=await http(clinic,{token});
  assert.equal(owned.status,200,'Doctor must see assigned visit after having valid credentials');
  assert.equal(owned.body.readiness?.ready??owned.body.ready,true);
  pass('AUTHORIZED_DOCTOR_PREVISIT_READINESS',owned.status);
  const denied=await http('/iam/accounts/other-admin-id',{token});
  assert.ok([403,404].includes(denied.status));
  pass('DOCTOR_CANNOT_READ_OTHER_ACCOUNTS',denied.status);
  const patient=await http('/patient/appointments/'+env.CAREPOINT_UAT_MEDICAL_APPOINTMENT_ID+'/prep',{token});
  assert.ok([403,404].includes(patient.status));
  pass('DOCTOR_CANNOT_IMPERSONATE_PATIENT',patient.status);
  console.log('RESULT MFA_DOCTOR_B_ASSIGNED_CLINIC '+checks+'/'+checks+' PASS');
}
main().catch(e=>{
  console.error('FAIL MFA_DOCTOR_B_PRIVATE_UAT: '+String(e.message).slice(0,125));
  process.exitCode=1;
});
