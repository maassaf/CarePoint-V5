import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {assessSource,atLeast,parseVersion,MIN_PATCH,RECOMMENDED_TARGET} from './v4-admin-next-security-gate.mjs';

const original={
  manifest:JSON.parse(readFileSync(new URL('../../apps/admin/package.json',import.meta.url),'utf8')),
  lock:JSON.parse(readFileSync(new URL('../../package-lock.json',import.meta.url),'utf8')),
  observedAtUtc:'2026-11-18T04:00:00.000Z',
};
const f=()=>structuredClone(original);
test('current Admin Next.js is blocked below November patch floor',()=>{
  const x=assessSource(f());
  assert.equal(x.result,'SECURITY_SOURCE_GATE_BLOCKED');
  assert.equal(x.reason,'BELOW_NOV_2026_PATCH_FLOOR');
  assert.equal(x.manifestNextVersion,'16.3.8');
  assert.equal(x.resolvedLockNextVersion,'16.3.8');
  assert.equal(x.manifestAndLockConsistent,true);
  assert.equal(x.sourceVersionFloorMet,false);
});
test('an upgraded manifest without an upgraded lock remains blocked',()=>{
  const data=f();data.manifest.dependencies.next='16.4.6';
  data.lock.packages['apps/admin'].dependencies.next='16.4.6';
  const x=assessSource(data);
  assert.equal(x.reason,'MANIFEST_LOCK_MISMATCH');
  assert.equal(x.controls.releaseEligible,false);
});
test('patched source and lock still require actual npm audit and isolated tests',()=>{
  const data=f();data.manifest.dependencies.next='16.4.6';
  data.lock.packages['apps/admin'].dependencies.next='16.4.6';
  data.lock.packages['apps/admin/node_modules/next'].version='16.4.6';
  const x=assessSource(data);
  assert.equal(x.result,'SOURCE_VERSION_FLOOR_MET_PENDING_AUDIT');
  assert.equal(x.controls.npmAuditCompleted,false);
  assert.equal(x.controls.typedAndSecurityTestsSucceeded,false);
  assert.equal(x.controls.releaseEligible,false);
  assert.equal(x.controls.productionDeploymentAuthorized,false);
  assert.equal(x.controls.primaryReady,false);
});
test('version at the documented patch floor passes only the source version gate',()=>{
  const data=f();data.manifest.dependencies.next=MIN_PATCH;
  data.lock.packages['apps/admin'].dependencies.next=MIN_PATCH;
  data.lock.packages['apps/admin/node_modules/next'].version=MIN_PATCH;
  assert.equal(assessSource(data).sourceVersionFloorMet,true);
});
test('earlier 16.4 patch does not meet floor',()=>{
  const data=f();data.manifest.dependencies.next='16.4.4';
  data.lock.packages['apps/admin'].dependencies.next='16.4.4';
  data.lock.packages['apps/admin/node_modules/next'].version='16.4.4';
  assert.equal(assessSource(data).sourceVersionFloorMet,false);
});
test('non-pinned Next.js versions fail closed',()=>{
  const data=f();data.manifest.dependencies.next='^16.4.6';
  assert.equal(assessSource(data).reason,'INVALID_OR_UNSUPPORTED_NEXT_VERSION');
});
test('missing Next.js lock resolution fails closed',()=>{
  const data=f();delete data.lock.packages['apps/admin/node_modules/next'];
  assert.equal(assessSource(data).result,'SECURITY_SOURCE_GATE_BLOCKED');
});
test('new major versions are not automatically considered safe',()=>{
  const data=f();data.manifest.dependencies.next='17.0.0';
  data.lock.packages['apps/admin'].dependencies.next='17.0.0';
  data.lock.packages['apps/admin/node_modules/next'].version='17.0.0';
  assert.equal(assessSource(data).sourceVersionFloorMet,false);
});
test('semver floor comparison handles numeric ordering and unsupported prereleases',()=>{
  assert.ok(atLeast('16.4.6','16.4.5'));
  assert.ok(atLeast('16.10.0','16.4.5'));
  assert.ok(!atLeast('16.4.4','16.4.5'));
  assert.equal(parseVersion('16.4.6-canary'),null);
  assert.equal(RECOMMENDED_TARGET,'16.4.6');
});
test('technical gate never fabricates clinical UAT acceptance',()=>{
  const x=assessSource(f());
  assert.equal(x.controls.clinicalUatPass,0);
  assert.equal(x.controls.independentSecurityReviewCompleted,false);
  assert.equal(x.controls.deployedContainerVersionAttested,false);
});
