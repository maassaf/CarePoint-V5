import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const load=name=>readFileSync(join(here,name),'utf8');
test('anonymous preflight requires private host and exact release identity',()=>{
 const text=load('preflight-device-check-http.mjs');
 assert.ok(text.includes("http://carepoint-v4-uat-api-20261012:4200/api/v1"));
 assert.ok(text.includes("0f97c912040a8a82536c7335afea8a587db2ac0d"));
 assert.ok(text.includes("process.env.CAREPOINT_UAT_API_BASE"));
 assert.ok(text.includes("health.body.release?.sha"));
 assert.ok(text.includes("health.body.dependencies?.postgres"));
 assert.ok(text.includes("health.body.dependencies?.redis"));
 assert.ok(text.includes("result.status"));
 assert.ok(!text.includes('http://carepoint-v4-test-api-1'));
});
test('authenticated waiver test is opted in and checks no mutation',()=>{
 const text=load('verify-device-check-http.mjs');
 assert.ok(text.includes("CAREPOINT_UAT_TEST_CONFIRM"));
 assert.ok(text.includes("CHECK_MANDATORY_DEVICE_WAIVER"));
 assert.ok(text.includes("expectedSha"));
 assert.ok(text.includes("status: 'NOT_APPLICABLE'"));
 assert.ok(text.includes("rejected.status, 400"));
 assert.ok(text.includes("?.status, 'PENDING'"));
 assert.ok(text.includes("after.body.readiness?.ready, false"));
 assert.ok(!text.includes("pilot.patient.a@") || text.includes("process.env"));
});
