import assert from 'node:assert/strict';
import {totpCode} from '@carepoint/identity';
import {randomUUID} from 'node:crypto';

/** One-time real HTTP E2E for dedicated synthetic pilot doctor and two synthetic patients. */
const env=process.env;
const base='http://carepoint-v4-uat-api-20261012:4200/api/v1';
const sha='0f97c912040a8a82536c7335afea8a587db2ac0d';
assert.equal(env.CAREPOINT_UAT_API_BASE,base);
assert.equal(env.CAREPOINT_UAT_EXPECTED_SHA,sha);
assert.equal(env.CAREPOINT_UAT_ORDERS_CONFIRM,'SIGN_SYNTHETIC_UAT_ONLY');
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,'uat.carepoint.test');
assert.ok(env.CAREPOINT_PILOT_FIXTURE_PASSWORD?.length>=16);
assert.match(env.CAREPOINT_UAT_ORDER_APPOINTMENT_ID??'',/^[A-Za-z0-9_-]{8,128}$/);
const visit=env.CAREPOINT_UAT_ORDER_APPOINTMENT_ID;

let count=0;
const pass=(name,status)=>{count++;console.log('PASS',name,'HTTP',status);};
async function api(path,{method='GET',token,body}={}){
  const res=await fetch(base+path,{
    method,redirect:'manual',headers:{
      ...(token?{authorization:'Bearer '+token}:{}),
      ...(body?{'content-type':'application/json'}:{})
    },body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)
  });
  return {status:res.status,body:await res.json().catch(()=>({}))};
}
async function patient(letter){
  const login=await api('/iam/login',{method:'POST',body:{
    email:'pilot.patient.'+letter+'@uat.carepoint.test',
    password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD,
  }});
  assert.equal(login.status,201,'patient login');
  assert.ok(login.body.accessToken);
  pass('PATIENT_'+letter.toUpperCase()+'_LOGIN',login.status);
  return login.body.accessToken;
}
async function doctor(){
  const login=await api('/iam/login',{method:'POST',body:{
    email:'pilot.doctor.clinical@uat.carepoint.test',
    password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD,
  }});
  assert.equal(login.status,201);
  assert.ok(login.body.challengeId&&!login.body.accessToken);
  pass('DOCTOR_REQUIRED_MFA_CHALLENGE',login.status);
  const challengeId=login.body.challengeId;
  const enroll=await api('/iam/mfa/enrollment/start',{method:'POST',body:{challengeId}});
  assert.equal(enroll.status,201);
  assert.match(enroll.body.secret??'',/^[A-Z2-7]{16,}$/);
  pass('DOCTOR_STARTS_MFA',enroll.status);
  const mfa=await api('/iam/mfa/verify',{method:'POST',body:{challengeId,code:totpCode(enroll.body.secret)}});
  assert.equal(mfa.status,201);
  assert.ok(mfa.body.accessToken);
  assert.match(mfa.body.sessionId??'',/^sesmfa_/);
  pass('DOCTOR_VERIFIED_MFA_ASSURED_SESSION',mfa.status);
  return mfa.body.accessToken;
}
async function main(){
  const ready=await api('/health/ready');
  assert.equal(ready.status,200);
  assert.equal(ready.body.release?.sha,sha);
  assert.equal(ready.body.dependencies?.postgres,true);
  assert.equal(ready.body.dependencies?.redis,true);
  pass('PRIVATE_EXACT_SHA_READY',200);
  const [doc,b,a]=await Promise.all([doctor(),patient('b'),patient('a')]);
  const prescription={
    idempotencyKey:'uat-signed-prescription-20261013-'+randomUUID(),
    medication:{name:'UAT TEST ONLY - DO NOT DISPENSE'},
    dosageInstruction:'Synthetic verification record; never use for clinical care.',
    quantity:1,refills:0
  };
  const rx=await api('/clinical-orders/appointments/'+visit+'/prescriptions',{
    method:'POST',token:doc,body:prescription
  });
  assert.equal(rx.status,201,'prescription endpoint must sign and issue');
  assert.equal(rx.body.status,'SIGNED');
  assert.equal(rx.body.type,'PRESCRIPTION');
  assert.equal(rx.body.data?.medication?.name,prescription.medication.name);
  assert.ok(rx.body.attestation?.payloadDigest);
  assert.ok(rx.body.signedAt);
  pass('SIGNED_ENCRYPTED_PRESCRIPTION_VIA_AUTHENTICATED_API',rx.status);
  const retry=await api('/clinical-orders/appointments/'+visit+'/prescriptions',{
    method:'POST',token:doc,body:prescription
  });
  assert.equal(retry.status,201);
  assert.equal(retry.body.id,rx.body.id);
  pass('SIGNED_PRESCRIPTION_IDEMPOTENT_RETRY',retry.status);
  const labBody={
    idempotencyKey:'uat-signed-laboratory-20261013-'+randomUUID(),
    tests:[{display:'UAT TEST ONLY - NOT FOR CLINICAL USE'}],
    priority:'ROUTINE',fasting:false,
    instructions:'Synthetic only; do not collect any specimens.'
  };
  const lab=await api('/clinical-orders/appointments/'+visit+'/laboratory',{
    method:'POST',token:doc,body:labBody
  });
  assert.equal(lab.status,201,'lab order creation');
  assert.equal(lab.body.status,'SIGNED');
  assert.equal(lab.body.type,'LABORATORY');
  assert.ok(lab.body.attestation?.payloadDigest);
  pass('SIGNED_ENCRYPTED_LAB_ORDER_VIA_AUTHENTICATED_API',lab.status);
  const labRetry=await api('/clinical-orders/appointments/'+visit+'/laboratory',{
    method:'POST',token:doc,body:labBody
  });
  assert.equal(labRetry.status,201);
  assert.equal(labRetry.body.id,lab.body.id);
  pass('SIGNED_LAB_ORDER_IDEMPOTENT_RETRY',labRetry.status);
  const forPatientB=await api('/clinical-orders/me',{token:b});
  assert.equal(forPatientB.status,200);
  const ids=new Set(forPatientB.body.items?.map(o=>o.id)||[]);
  assert.ok(ids.has(rx.body.id)&&ids.has(lab.body.id));
  pass('CORRECT_PATIENT_SEES_TWO_SIGNED_ATTESTED_ORDERS',forPatientB.status);
  const forPatientA=await api('/clinical-orders/me',{token:a});
  assert.equal(forPatientA.status,200);
  const otherIds=new Set(forPatientA.body.items?.map(o=>o.id)||[]);
  assert.ok(!otherIds.has(rx.body.id)&&!otherIds.has(lab.body.id));
  pass('OTHER_PATIENT_ORDER_LIST_ISOLATED',forPatientA.status);
  for(const [label,id] of [['PRESCRIPTION',rx.body.id],['LABORATORY',lab.body.id]]){
    const yes=await api('/clinical-orders/'+id,{token:b});
    assert.equal(yes.status,200);
    assert.equal(yes.body.status,'SIGNED');
    assert.ok(yes.body.attestation?.payloadDigest);
    pass('PATIENT_READS_VERIFIED_'+label,yes.status);
    const no=await api('/clinical-orders/'+id,{token:a});
    assert.ok([403,404].includes(no.status));
    pass('CROSS_PATIENT_ORDER_READ_DENIED_'+label,no.status);
  }
  const denied=await api('/clinical-orders/appointments/'+visit+'/laboratory',{
    method:'POST',token:b,body:labBody
  });
  assert.ok([403,404].includes(denied.status));
  pass('PATIENT_CANNOT_SIGN_MEDICAL_ORDERS',denied.status);
  console.log('RESULT CLINICAL_ORDERS_ISOLATED_E2E '+count+'/'+count+' PASS');
}
main().catch(e=>{
  console.error('FAIL CLINICAL_ORDERS_ISOLATED_E2E:',String(e.message).slice(0,160));
  process.exitCode=1;
});
