import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { assessSource, MIN_PATCH, atLeast } from "./v4-admin-next-security-gate.mjs";

const manifest=JSON.parse(readFileSync(new URL("../../apps/admin/package.json",import.meta.url)));
const lock=JSON.parse(readFileSync(new URL("../../package-lock.json",import.meta.url)));
const snapshot=()=>({
  manifest:structuredClone(manifest),
  lock:structuredClone(lock),
  observedAtUtc:"2026-11-18T05:45:00.000Z",
});

test("real candidate pins exactly one hoisted Next.js 16.4.6 resolution",()=>{
  const x=assessSource(snapshot());
  assert.equal(x.result,"SOURCE_VERSION_FLOOR_MET_PENDING_AUDIT");
  assert.equal(x.resolvedLockNextPath,"node_modules/next");
  assert.equal(x.resolvedLockNextVersion,"16.4.6");
  assert.equal(x.manifestAndLockConsistent,true);
  assert.equal(x.sourceVersionFloorMet,true);
});

test("two duplicated Next resolutions are ambiguous even if versions match",()=>{
  const x=snapshot();
  x.lock.packages["apps/admin/node_modules/next"]={version:"16.4.6"};
  assert.equal(assessSource(x).reason,"AMBIGUOUS_OR_MISSING_NEXT_RESOLUTION");
});

test("missing Next resolution is blocked",()=>{
  const x=snapshot();
  delete x.lock.packages["node_modules/next"];
  assert.equal(assessSource(x).result,"SECURITY_SOURCE_GATE_BLOCKED");
});

test("manifest and workspace lock must agree on the same Next version",()=>{
  const x=snapshot();
  x.lock.packages["apps/admin"].dependencies.next="16.3.8";
  assert.equal(assessSource(x).reason,"MANIFEST_LOCK_MISMATCH");
});

test("a pinned vulnerable 16.3.8 baseline cannot pass the patch gate",()=>{
  const x=snapshot();
  x.manifest.dependencies.next="16.3.8";
  x.lock.packages["apps/admin"].dependencies.next="16.3.8";
  x.lock.packages["node_modules/next"].version="16.3.8";
  assert.equal(assessSource(x).reason,"BELOW_NOV_2026_PATCH_FLOOR");
});

test("unbounded version ranges are not allowed in a release candidate",()=>{
  const x=snapshot();
  x.manifest.dependencies.next="^16.4.6";
  assert.equal(assessSource(x).reason,"INVALID_OR_UNSUPPORTED_NEXT_VERSION");
});

test("unsupported future major versions require separate approval",()=>{
  const x=snapshot();
  x.manifest.dependencies.next="17.0.0";
  x.lock.packages["apps/admin"].dependencies.next="17.0.0";
  x.lock.packages["node_modules/next"].version="17.0.0";
  assert.equal(assessSource(x).result,"SECURITY_SOURCE_GATE_BLOCKED");
});

test("the documented 16.4.5 security floor is accepted as a source version only",()=>{
  const x=snapshot();
  x.manifest.dependencies.next=MIN_PATCH;
  x.lock.packages["apps/admin"].dependencies.next=MIN_PATCH;
  x.lock.packages["node_modules/next"].version=MIN_PATCH;
  assert.equal(assessSource(x).sourceVersionFloorMet,true);
});

test("semantic numeric ordering handles 16.4.10 correctly",()=>{
  assert.equal(atLeast("16.4.10","16.4.6"),true);
  assert.equal(atLeast("16.4.4","16.4.5"),false);
});

test("passing the source gate does not grant any release permission",()=>{
  const x=assessSource(snapshot());
  assert.equal(x.controls.releaseEligible,false);
  assert.equal(x.controls.productionDeploymentAuthorized,false);
  assert.equal(x.controls.deployedContainerVersionAttested,false);
  assert.equal(x.controls.npmAuditCompleted,false);
  assert.equal(x.controls.clinicalUatPass,0);
  assert.equal(x.controls.primaryReady,false);
});
