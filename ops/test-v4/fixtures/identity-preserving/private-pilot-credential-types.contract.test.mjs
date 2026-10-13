import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const fixture=readFileSync(new URL('../../../../services/api/src/scripts/bootstrap-private-pilot.ts',import.meta.url),'utf8');
const gate=readFileSync(new URL('../../../../services/api/src/security/provider-operational-credential.service.ts',import.meta.url),'utf8');
function methodBlock(name,end){
  const i=fixture.indexOf('async function '+name+'(');
  const j=fixture.indexOf('async function '+end+'(',i+1);
  assert.ok(i>=0&&j>i);
  return fixture.slice(i,j);
}
test('doctor pilot credential matches mandatory medical-license type',()=>{
  const s=methodBlock('doctorFixture','otherProviderFixture');
  assert.ok(s.includes('ensureCredential(provider.id, `SYN-PILOT-DOC-${suffix}-MED`, "medical-license")'));
  assert.match(gate,/principal\.role === "DOCTOR"\s*\?\s*\["medical-license"\]/);
});
test('other-provider pilot retains category professional-license',()=>{
  const s=methodBlock('otherProviderFixture','ensureCredential');
  assert.ok(s.includes('ensureCredential(provider.id, `SYN-PILOT-OTH-${suffix}`, "professional-license")'));
});
test('pilot credential creation is type-scoped and additive',()=>{
  const s=methodBlock('ensureCredential','ensureService');
  assert.match(s,/findFirst\(\{\s*where:\s*\{\s*providerId,\s*number,\s*type\s*\}/);
  assert.match(s,/data:\s*\{\s*providerId,\s*type,/);
  assert.doesNotMatch(s,/\.delete\(|\.deleteMany\(|\.update\(/);
});
test('pilot fixture script keeps database and confirmation guards',()=>{
  assert.match(fixture,/CAREPOINT_PILOT_FIXTURES_CONFIRM/);
  assert.match(fixture,/DATABASE_URL/);
  assert.match(fixture,/pilot\|staging\|uat/);
  assert.match(fixture,/CAREPOINT_PRIVATE_PILOT/);
});
