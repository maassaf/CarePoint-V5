import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {F3_SHA,CHECKS,PORTS,assertInput,runPreflight} from './v4-f3-private-preflight.mjs';

const here=dirname(fileURLToPath(import.meta.url));
const target=JSON.parse(readFileSync(join(here,'D002_SELECTED_F3_TARGET_20261118.json'),'utf8'));
const env={CPV4_F3_PRIVATE_PREFLIGHT:'1'};
function fetcher({apiSha=F3_SHA,badStatusFor=null,onCall=()=>{}}={}){
  return async function(url,options){
    const parsed=new URL(url);
    onCall(parsed,options);
    const service=Object.keys(PORTS).find(name=>PORTS[name]===Number(parsed.port));
    const content=service==='api'?JSON.stringify({status:'ok',release:{sha:apiSha}}):'<html><body>synthetic static frontend</body></html>';
    const raw=new TextEncoder().encode(content);
    return {status:service===badStatusFor?503:200,arrayBuffer:async()=>raw.buffer};
  };
}
const now=()=> '2026-11-18T02:10:00.000Z';
test('preflight checks seven private endpoints and retains all release gates',async()=>{
  const calls=[];
  const result=await runPreflight({env,target,fetchImpl:fetcher({onCall:(url,options)=>calls.push([url,options])}),now});
  assert.equal(result.checksPassed,7);
  assert.equal(result.checksTotal,CHECKS.length);
  assert.equal(result.result,'INFRASTRUCTURE_PRECHECK_PASS_NOT_CLINICAL_UAT');
  assert.equal(result.selectedPrivateSha,F3_SHA);
  assert.equal(result.checks.filter(x=>x.service==='api').length,2);
  assert.equal(result.limitations.clinicalUatAcceptedPass,0);
  assert.equal(result.limitations.primaryReady,false);
  assert.equal(result.limitations.frontendBundleIdentityVerified,false);
  assert.equal(result.limitations.authenticatedClinicalUatExecuted,false);
  assert.ok(calls.every(([url,opt])=>url.hostname==='127.0.0.1'&&opt.method==='GET'&&opt.redirect==='manual'&&!opt.headers.Authorization));
});
test('explicit invocation is mandatory',()=>{
  assert.throws(()=>assertInput({env:{},target}),/opt-in/);
});
test('an unexpected selected SHA fails before network calls',async()=>{
  const changed=structuredClone(target);
  changed.selectedPrivateTargetSha='a'.repeat(40);
  await assert.rejects(()=>runPreflight({env,target:changed,fetchImpl:fetcher(),now}));
});
test('a changed port fails before network calls',()=>{
  const changed=structuredClone(target);
  changed.selectedPrivatePorts.api=4400;
  assert.throws(()=>assertInput({env,target:changed}),/port/);
});
test('public or alternate base URLs are refused',()=>{
  assert.throws(()=>assertInput({env:{...env,CPV4_F3_PRIVATE_BASE_URL:'http://127.0.0.1:4400/'},target}),/another runtime/);
  assert.throws(()=>assertInput({env:{...env,CPV4_F3_PRIVATE_BASE_URL:'https://apiv4.example.org/'},target}),/another runtime/);
});
test('a failed private application entry does not report preflight success',async()=>{
  await assert.rejects(()=>runPreflight({env,target,fetchImpl:fetcher({badStatusFor:'doctor'}),now}),/HTTP status/);
});
test('wrong selected runtime SHA cannot pass',async()=>{
  await assert.rejects(()=>runPreflight({env,target,fetchImpl:fetcher({apiSha:'f'.repeat(40)}),now}),/SHA_MISMATCH/);
});
test('a stale or changed approved definition cannot be silently used',()=>{
  const changed=structuredClone(target);
  changed.definitionSha256='f'.repeat(64);
  assert.throws(()=>assertInput({env,target:changed}));
});
test('read-only preflight retains selected case count as planning only',async()=>{
  const result=await runPreflight({env,target,fetchImpl:fetcher(),now});
  assert.equal(target.cases.length,52);
  assert.ok(target.cases.every(x=>x.executionStatus==='NOT_RUN'));
  assert.ok(result.checks.every(x=>x.httpStatus===200));
  assert.ok(!result.limitations.productionDeploymentAuthorized);
});
