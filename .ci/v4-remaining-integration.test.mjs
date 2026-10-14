import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const runner=fileURLToPath(new URL('./v4-remaining-integration.mjs',import.meta.url));
const sha='a'.repeat(40);
const good={PATH:process.env.PATH,CI:'true',GITHUB_ACTIONS:'true',
 GITHUB_REPOSITORY:'netctc/CarePoint-V4',GITHUB_REF:'refs/heads/ci/v4-remaining-integration-20261014',
 CAREPOINT_V4_INTEGRATION_CONFIRM:'CI_DISPOSABLE_REMAINING_22',NODE_ENV:'test',
 CAREPOINT_EXPECTED_SOURCE_SHA:sha,CAREPOINT_RELEASE_SHA:sha,
 CAREPOINT_API_URL:'http://127.0.0.1:4000/api/v1',CAREPOINT_ADMIN_URL:'http://localhost:3000',
 DATABASE_URL:'postgresql://ci:dummy@postgres:5432/carepoint_v4_integration_remaining?schema=public',
 REDIS_URL:'redis://redis:6379/0',SMART_FHIR_BASE_URL:'http://127.0.0.1:4000/api/v1/fhir/R4',
 PAYMENT_GATEWAY_PROVIDER:'mock',INSURANCE_GATEWAY_PROVIDER:'mock',CLAIMS_GATEWAY_PROVIDER:'mock',
 NOTIFICATION_GATEWAY_PROVIDER:'mock',TELEHEALTH_PROVIDER:'mock',DOCUMENT_SCAN_PROVIDER:'mock',
 DICOMWEB_PROVIDER:'dicomweb',DICOMWEB_BASE_URL:'https://pacs.carepoint.test/dicomweb/',
 CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED:'false'};
function run(changes={}){return spawnSync(process.execPath,[runner,'--check'],{env:{...good,...changes},encoding:'utf8'});}
test('accepts only the explicitly confirmed disposable CI service profile',()=>{
 const r=run();assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/isolation PASS/);
});
for(const [name,changes]of Object.entries({
 'active V4 API':{CAREPOINT_API_URL:'http://127.0.0.1:4400/api/v1'},
 'active V3 API':{CAREPOINT_API_URL:'http://127.0.0.1:4300/api/v1'},
 'active database':{DATABASE_URL:'postgresql://ci:dummy@postgres:5432/carepoint_v4_test'},
 'database URI override':{DATABASE_URL:good.DATABASE_URL+'&host=carepoint-v4-test-postgres-1'},
 'external Redis':{REDIS_URL:'redis://live.example.test:6379/0'},
 'missing consent':{CAREPOINT_V4_INTEGRATION_CONFIRM:''},
 'non-CI execution':{GITHUB_ACTIONS:'false'},
 'another repository':{GITHUB_REPOSITORY:'netctc/CarePoint-New'},
 'unreviewed ref':{GITHUB_REF:'refs/heads/main'},
 'source mismatch':{CAREPOINT_RELEASE_SHA:'b'.repeat(40)},
 'invalid source identity':{CAREPOINT_EXPECTED_SOURCE_SHA:'83b84987'},
 'real payments':{PAYMENT_GATEWAY_PROVIDER:'stripe'},
 'external DICOM endpoint':{DICOMWEB_BASE_URL:'https://pacs.example.com/dicomweb/'},
 'external provider credentials':{TWILIO_AUTH_TOKEN:'dummy-test-only-sentinel'},
 'active financial gate':{CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED:'true'},
})){test('rejects '+name,()=>assert.notEqual(run(changes).status,0));}
