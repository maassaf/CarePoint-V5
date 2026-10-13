import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const folder=path.dirname(fileURLToPath(import.meta.url));
const mock=path.join(folder,'http-gates-adversarial.mock.mjs');
const preflight=path.join(folder,'preflight-device-check-http.mjs');
const verified=path.join(folder,'verify-device-check-http.mjs');
const params={
  CAREPOINT_UAT_API_BASE:'http://carepoint-v4-uat-api-20261012:4200/api/v1',
  CAREPOINT_UAT_EXPECTED_SHA:'0f97c912040a8a82536c7335afea8a587db2ac0d',
  CAREPOINT_UAT_TELE_APPOINTMENT_ID:'uat-tele-test-01',
  CAREPOINT_PILOT_FIXTURE_PASSWORD:'mock-offline-password-not-valid-anywhere',
  CAREPOINT_PILOT_FIXTURE_EMAIL_DOMAIN:'uat.carepoint.test',
};
function simulate(file,scenario,extra={}){
  const env={...process.env,...params,...extra,CAREPOINT_UAT_MOCK_SCENARIO:scenario};
  return spawnSync(process.execPath,['--import',mock,file],{
    env,encoding:'utf8',timeout:15000,maxBuffer:512*1024,
  });
}
const checks=[
  ['preflight accepts exact healthy SHA',preflight,'baseline',true,{}],
  ['preflight refuses old release SHA',preflight,'stale_sha',false,{}],
  ['preflight refuses PostgreSQL outage',preflight,'pg_down',false,{}],
  ['preflight refuses Redis outage',preflight,'redis_down',false,{}],
  ['preflight refuses anonymous route exposure',preflight,'anonymous_leak',false,{}],
  ['preflight refuses live host',preflight,'baseline',false,{CAREPOINT_UAT_API_BASE:'http://carepoint-v4-test-api-1:4200/api/v1'}],
  ['authenticated read-only succeeds',verified,'baseline',true,{}],
  ['authenticated guarded PATCH rejects correctly',verified,'baseline',true,{CAREPOINT_UAT_TEST_CONFIRM:'CHECK_MANDATORY_DEVICE_WAIVER'}],
  ['authenticated guard refuses stale release',verified,'stale_sha',false,{}],
  ['authenticated guard refuses cross-patient leak',verified,'cross_patient_leak',false,{}],
  ['authenticated guard refuses missing mandatory device',verified,'missing_device',false,{}],
  ['authenticated guard refuses premature readiness',verified,'premature_readiness',false,{}],
  ['authenticated guard refuses accepted waiver',verified,'accepted_waiver',false,{CAREPOINT_UAT_TEST_CONFIRM:'CHECK_MANDATORY_DEVICE_WAIVER'}],
  ['authenticated guard rejects 400 after mutation',verified,'mutated_on_400',false,{CAREPOINT_UAT_TEST_CONFIRM:'CHECK_MANDATORY_DEVICE_WAIVER'}],
  ['authenticated guard refuses wrong host',verified,'baseline',false,{CAREPOINT_UAT_API_BASE:'http://carepoint-v4-test-api-1:4200/api/v1'}],
];
for(const [name,file,scenario,expectSuccess,extra] of checks){
  test(name,()=>{
    const result=simulate(file,scenario,extra);
    const output=(result.stdout??'')+' '+(result.stderr??'');
    assert.equal(result.error,undefined,'test runner process timed out or crashed');
    assert.equal(result.status===0,expectSuccess,
      'Wrong exit for '+name+': '+result.status+' '+output.slice(-500));
    assert.ok(output.includes(expectSuccess?'PASS':'FAIL') ||
      (!expectSuccess && (output.includes('BLOCKED') || output.includes('AssertionError'))),
      'No expected pass/fail evidence for '+name);
  });
}
