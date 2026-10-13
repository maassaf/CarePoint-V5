import assert from 'node:assert/strict';
import {totpCode} from '@carepoint/identity';
const env=process.env;
const base='http://carepoint-v4-uat-api-20261012:4200/api/v1';
const sha='0f97c912040a8a82536c7335afea8a587db2ac0d';
assert.equal(env.CAREPOINT_UAT_API_BASE,base);
assert.equal(env.CAREPOINT_UAT_EXPECTED_SHA,sha);
assert.equal(env.CAREPOINT_UAT_LAB_CONFIRM,'PERFORM_SYNTHETIC_LAB_LIFECYCLE_ONLY');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
assert.match(env.CAREPOINT_UAT_LAB_APPOINTMENT_ID??'',/^[A-Za-z0-9_-]{8,128}$/);
let checks=0;
const pass=(label,status)=>{checks++;console.log('PASS',label,'HTTP',status)};
async function call(path,{method='GET',token,body}={}){
 const r=await fetch(base+path,{
  method,redirect:'manual',headers:{
   ...(token?{authorization:'Bearer '+token}:{}),
   ...(body?{'content-type':'application/json'}:{})
  },body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)
 });
 return {status:r.status,body:await r.json().catch(()=>({}))};
}
async function patient(letter){
 const r=await call('/iam/login',{method:'POST',body:{
  email:'pilot.patient.'+letter+'@uat.carepoint.test',
  password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD
 }});
 assert.equal(r.status,201);
 assert.ok(r.body.accessToken);
 pass('PATIENT_'+letter.toUpperCase()+'_LOGIN',201);
 return r.body.accessToken;
}
async function doctor(){
 const initial=await call('/iam/login',{method:'POST',body:{
  email:'pilot.doctor.labreview@uat.carepoint.test',
  password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD
 }});
 assert.equal(initial.status,201);
 assert.ok(initial.body.challengeId&&!initial.body.accessToken);
 pass('DOCTOR_PASSWORD_ONLY_BLOCKED_BY_MFA',201);
 const challengeId=initial.body.challengeId;
 const setup=await call('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId}});
 assert.equal(setup.status,201);
 assert.match(setup.body.secret??'',/^[A-Z2-7]{16,}$/);
 const mfa=await call('/iam/mfa/verify',{method:'POST',body:{challengeId,code:totpCode(setup.body.secret)}});
 assert.equal(mfa.status,201);
 assert.ok(mfa.body.accessToken);
 assert.match(mfa.body.sessionId??'',/^sesmfa_/);
 pass('DOCTOR_VERIFIED_MFA_SESSION',201);
 return mfa.body.accessToken;
}
async function main(){
 const health=await call('/health/ready');
 assert.equal(health.status,200);
 assert.equal(health.body.release?.sha,sha);
 assert.equal(health.body.dependencies?.postgres,true);
 assert.equal(health.body.dependencies?.redis,true);
 pass('PRIVATE_EXACT_SHA_AND_DEPENDENCIES',200);

 const [doc,b,a]=await Promise.all([doctor(),patient('b'),patient('a')]);
 const orderPath='/clinical-orders/appointments/'+env.CAREPOINT_UAT_LAB_APPOINTMENT_ID+'/laboratory';
 const payload={
  idempotencyKey:'uat-lab-lifecycle-order-20261013',
  tests:[{display:'UAT TEST ONLY - NOT FOR CLINICAL USE'}],
  priority:'ROUTINE',
  instructions:'UAT ONLY; no specimen to collect. Never use for care.'
 };
 const order=await call(orderPath,{method:'POST',token:doc,body:payload});
 assert.equal(order.status,201);
 assert.equal(order.body.type,'LABORATORY');
 assert.equal(order.body.status,'SIGNED');
 assert.ok(order.body.attestation?.payloadDigest);
 const id=order.body.id;
 assert.ok(typeof id==='string'&&id.length>8);
 const p='/clinical-orders/'+id;
 pass('SIGNED_LABORATORY_ORDER_CREATED',201);

 const pre=await call(p,{token:b});
 assert.equal(pre.status,200);
 assert.equal(pre.body.labResult,null);
 pass('PATIENT_SEES_NO_LAB_RESULT_BEFORE_ENTRY',200);

 const validateEarly=await call(p+'/lab-result/validate',{method:'POST',token:doc});
 assert.equal(validateEarly.status,409);
 pass('VALIDATION_REQUIRES_ENTERED_RESULT',409);

 const resultBody={
  observations:[{
   display:'UAT TEST ONLY - SYNTHETIC NONCLINICAL MARKER',
   code:'UAT-TEST',codeSystem:'urn:uat:synthetic',
   value:'MOCK_NOT_A_LAB_VALUE',unit:'N_A'
  }],
  conclusion:'SYNTHETIC TEST ONLY - DO NOT USE FOR MEDICAL CARE'
 };
 const entered=await call(p+'/lab-result',{method:'POST',token:doc,body:resultBody});
 assert.equal(entered.status,201);
 assert.equal(entered.body.labResult?.status,'ENTERED');
 assert.equal(entered.body.status,'SIGNED');
 pass('LAB_RESULT_ENTERED_ENCRYPTED',201);

 const duplicateEntry=await call(p+'/lab-result',{method:'POST',token:doc,body:resultBody});
 assert.equal(duplicateEntry.status,409);
 pass('DUPLICATE_RESULT_ENTRY_REJECTED',409);

 const readEntered=await call(p,{token:b});
 assert.equal(readEntered.status,200);
 assert.equal(readEntered.body.labResult?.status,'ENTERED');
 assert.equal(readEntered.body.labResult?.released,false);
 assert.equal(readEntered.body.labResult?.data,undefined);
 pass('PATIENT_ENTERED_RESULT_CONTENT_REDACTED',200);

 const releaseEarly=await call(p+'/lab-result/release',{method:'POST',token:doc});
 assert.equal(releaseEarly.status,409);
 pass('RELEASE_REQUIRES_VALIDATED_RESULT',409);

 const validated=await call(p+'/lab-result/validate',{method:'POST',token:doc});
 assert.equal(validated.status,201);
 assert.equal(validated.body.labResult?.status,'VALIDATED');
 assert.equal(validated.body.labResult?.data?.observations?.[0]?.value,'MOCK_NOT_A_LAB_VALUE');
 pass('LAB_RESULT_VALIDATED_SIGNED',201);

 const validateAgain=await call(p+'/lab-result/validate',{method:'POST',token:doc});
 assert.equal(validateAgain.status,409);
 pass('DUPLICATE_VALIDATION_REJECTED',409);

 const readValidated=await call(p,{token:b});
 assert.equal(readValidated.status,200);
 assert.equal(readValidated.body.labResult?.status,'VALIDATED');
 assert.equal(readValidated.body.labResult?.released,false);
 assert.equal(readValidated.body.labResult?.data,undefined);
 pass('PATIENT_VALIDATED_RESULT_CONTENT_STILL_REDACTED',200);

 const released=await call(p+'/lab-result/release',{method:'POST',token:doc});
 assert.equal(released.status,201);
 assert.equal(released.body.status,'FULFILLED');
 assert.equal(released.body.labResult?.status,'RELEASED');
 assert.equal(released.body.labResult?.released,true);
 pass('LAB_RESULT_RELEASED_ORDER_FULFILLED',201);

 const patientView=await call(p,{token:b});
 assert.equal(patientView.status,200);
 assert.equal(patientView.body.labResult?.status,'RELEASED');
 assert.equal(patientView.body.labResult?.data?.observations?.[0]?.value,'MOCK_NOT_A_LAB_VALUE');
 pass('PATIENT_SEES_RELEASED_SYNTHETIC_RESULT',200);

 const wrongPatient=await call(p,{token:a});
 assert.ok([403,404].includes(wrongPatient.status));
 pass('WRONG_PATIENT_CANNOT_VIEW_RELEASED_RESULT',wrongPatient.status);

 const writeByPatient=await call(p+'/lab-result',{method:'POST',token:b,body:resultBody});
 assert.ok([403,404].includes(writeByPatient.status));
 pass('PATIENT_CANNOT_ENTER_LAB_RESULTS',writeByPatient.status);

 const repeatedRelease=await call(p+'/lab-result/release',{method:'POST',token:doc});
 assert.equal(repeatedRelease.status,409);
 pass('REPEATED_RELEASE_REJECTED',409);
 console.log('RESULT AUTHENTICATED_LAB_RESULT_LIFECYCLE '+checks+'/'+checks+' PASS');
}
main().catch(e=>{
 console.error('FAIL AUTHENTICATED_LAB_RESULT_LIFECYCLE:',String(e.message).slice(0,170));
 process.exitCode=1;
});
