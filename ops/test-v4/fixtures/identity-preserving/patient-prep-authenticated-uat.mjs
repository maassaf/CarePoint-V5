import assert from 'node:assert/strict';

const env = process.env;
const BASE = 'http://carepoint-v4-uat-api-20261012:4200/api/v1';
if (env.CAREPOINT_UAT_TEST_CONFIRM !== 'RUN_ISOLATED_V4_PREP_UAT') {
  throw new Error('Explicit isolated V4 UAT confirmation required.');
}
if (env.CAREPOINT_UAT_API_BASE !== BASE) {
  throw new Error('Public or active API URLs are prohibited.');
}
if (!/^[a-f0-9]{40}$/.test(env.CAREPOINT_UAT_EXPECTED_SHA ?? '')) {
  throw new Error('A full build SHA is required.');
}
for (const key of [
  'CAREPOINT_PILOT_FIXTURE_PASSWORD',
  'CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN',
  'CAREPOINT_UAT_APPT_A_CLINIC_ID',
  'CAREPOINT_UAT_APPT_A_HOME_ID',
  'CAREPOINT_UAT_APPT_B_CLINIC_ID',
]) {
  if (!env[key]) throw new Error('Missing UAT setting '+key);
}
assert.equal(env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN, 'uat.carepoint.test');
let checks = 0;
function passed(label, status) { checks++; console.log('PASS '+label+' HTTP '+status); }
async function request(path, token, method='GET', data) {
  const r=await fetch(BASE+path,{
    method,
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'content-type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined,
    signal:AbortSignal.timeout(8000),
  });
  return {status:r.status,body:await r.json().catch(()=>({}))};
}
async function login(alias){
  const result=await request('/iam/login',null,'POST',{
    email:'pilot.patient.'+alias+'@'+env.CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN,
    password:env.CAREPOINT_PILOT_FIXTURE_PASSWORD,
  });
  assert.equal(result.status,201);
  assert.equal(typeof result.body.accessToken,'string');
  passed('LOGIN_'+alias.toUpperCase(),result.status);
  return result.body.accessToken;
}
async function own(label,id,token){
  const x=await request('/patient/appointments/'+id+'/prep',token);
  assert.equal(x.status,200);
  assert.equal(x.body.appointmentId,id);
  assert.equal(x.body.tasks?.length,3);
  assert.deepEqual(x.body.tasks.map(a=>a.code).sort(),
    ['PREPARE_QUESTIONS','REVIEW_DOCUMENTS','UPDATE_MEASUREMENTS'].sort());
  passed(label,x.status);
}
async function deny(label,path,token,method='GET',data){
  const x=await request(path,token,method,data);
  assert.ok([403,404].includes(x.status),label+' should have been denied');
  passed(label,x.status);
}
async function main(){
  const h=await request('/health/ready');
  assert.equal(h.status,200);
  assert.equal(h.body.release?.sha,env.CAREPOINT_UAT_EXPECTED_SHA);
  assert.equal(h.body.dependencies?.postgres,true);
  assert.equal(h.body.dependencies?.redis,true);
  passed('ISOLATED_SHA_AND_DEPENDENCIES',h.status);
  const [a,b]=await Promise.all([login('a'),login('b')]);
  const ca=env.CAREPOINT_UAT_APPT_A_CLINIC_ID;
  const ha=env.CAREPOINT_UAT_APPT_A_HOME_ID;
  const cb=env.CAREPOINT_UAT_APPT_B_CLINIC_ID;
  await own('A_CLINIC_READ',ca,a);
  await own('A_HOME_READ',ha,a);
  await own('B_CLINIC_READ',cb,b);
  await deny('A_CANNOT_READ_B','/patient/appointments/'+cb+'/prep',a);
  await deny('B_CANNOT_READ_A','/patient/appointments/'+ca+'/prep',b);
  await deny('B_CANNOT_WRITE_A','/patient/appointments/'+ca+'/prep/REVIEW_DOCUMENTS',
    b,'PATCH',{status:'COMPLETED',sourceRef:'uat-example'});
  const invalid=await request('/patient/appointments/'+ca+'/prep/UPDATE_MEASUREMENTS',
    a,'PATCH',{status:'COMPLETED'});
  assert.equal(invalid.status,400);
  passed('REQUIRED_SOURCE_REF_DENIED',invalid.status);
  const orders=await request('/clinical-orders/me',a);
  assert.equal(orders.status,200);
  passed('PATIENT_ORDER_LIST',orders.status);
  await deny('PATIENT_PROVIDER_QUEUE_DENIED','/provider/work-queue',a);
  if(env.CAREPOINT_UAT_ALLOW_MUTATION==='true'){
    const x=await request('/patient/appointments/'+ca+'/prep/PREPARE_QUESTIONS',
      a,'PATCH',{status:'COMPLETED'});
    assert.equal(x.status,200);
    assert.ok(x.body.tasks.some(t=>t.code==='PREPARE_QUESTIONS'&&t.status==='COMPLETED'));
    passed('AUTHORIZED_PREP_COMPLETION',x.status);
  }
  console.log('RESULT authenticated-isolated-prep '+checks+'/'+checks+' PASS');
}
main().catch(error=>{
  console.error('FAIL authenticated-isolated-prep: '+error.message);
  process.exitCode=1;
});
