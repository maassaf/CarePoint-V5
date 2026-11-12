import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assertUat52PreflightInput,runUat52Preflight} from '../ops/test-v4/v4-uat52-exact-sha-preflight.mjs';
const sha='57b5b667109e2972e59be18657b5996edf639ea4';
const earlier='e8f29e5effe125c8304f76b2cb67858e4c8e0cdd';
const env={CAREPOINT_V4_UAT52_PREFLIGHT:'1'};
function mock(served=sha,healthStatus=200,readyStatus=200){
 const calls=[];
 const fetchImpl=async(url,opts)=>{
   calls.push({url:url.href,opts});
   if(url.pathname==='/api/v1/health')
     return {status:healthStatus,json:async()=>({release:{sha:served}})};
   return {status:readyStatus,body:{cancel:async()=>{}}};
 };
 return {calls,fetchImpl};
}
test('requires exact explicit opt-in and exact 40-char SHA',()=>{
 for(const val of [undefined,'true','0',''])assert.throws(()=>assertUat52PreflightInput({...env,CAREPOINT_V4_UAT52_PREFLIGHT:val},sha),/opt-in/);
 for(const val of [undefined,'bad',sha.slice(0,12),sha.toUpperCase()])
   assert.throws(()=>assertUat52PreflightInput(env,val),/40-character/);
});
test('requires exact V4 loopback with no redirected alternate base',()=>{
 for(const u of ['http://localhost:4400','http://127.0.0.1:4300',
   'http://127.0.0.1:4401','https://127.0.0.1:4400',
   'http://127.0.0.1:4400/health','http://127.0.0.1:4400/?t=1',
   'http://user:pass@127.0.0.1:4400','http://127.0.0.1:4400.evil.invalid']){
   assert.throws(()=>assertUat52PreflightInput({...env,CAREPOINT_V4_UAT52_BASE_URL:u},sha),/loopback/);
 }
});
test('mock exact API SHA and readiness pass but no UAT case PASS',async()=>{
 const m=mock();
 const r=await runUat52Preflight({env,expectedSha:sha,fetchImpl:m.fetchImpl});
 assert.equal(r.status,'V4_UAT52_SOURCE_PRECHECK_PASS');
 assert.equal(r.servedSha,sha);assert.equal(r.casePassCount,0);
 assert.equal(r.clientShaAttested,false);
 assert.equal(r.authenticatedUatExecuted,false);
 assert.equal(r.primaryReady,false);
 assert.deepEqual(m.calls.map(x=>x.url),[
   'http://127.0.0.1:4400/api/v1/health','http://127.0.0.1:4400/api/v1/health/ready']);
 assert.equal(m.calls.every(x=>x.opts.method==='GET'&&x.opts.redirect==='manual'),true);
 assert.equal(m.calls.some(x=>Object.keys(x.opts.headers).some(k=>/auth|cookie/i.test(k))),false);
});
test('observed old SHA fails closed before any UAT or readiness request',async()=>{
 const m=mock(earlier);
 await assert.rejects(runUat52Preflight({env,expectedSha:sha,fetchImpl:m.fetchImpl}),/CANDIDATE_SHA_MISMATCH/);
 assert.equal(m.calls.length,1);
});
test('missing/malformed deployed SHA fails without assumed identity',async()=>{
 for(const value of [null,'',sha.slice(0,10),sha.toUpperCase()]){
  const m=mock(value);
  await assert.rejects(runUat52Preflight({env,expectedSha:sha,fetchImpl:m.fetchImpl}),/NOT_ATTESTED/);
 }
});
test('fail closed on health and readiness non-200',async()=>{
 for(const code of [401,403,404,500,302]){
  const m=mock(sha,code);
  await assert.rejects(runUat52Preflight({env,expectedSha:sha,fetchImpl:m.fetchImpl}),/HEALTH_UNEXPECTED_STATUS/);
  assert.equal(m.calls.length,1);
  const r=mock(sha,200,code);
  await assert.rejects(runUat52Preflight({env,expectedSha:sha,fetchImpl:r.fetchImpl}),/READINESS_UNEXPECTED_STATUS/);
 }
});
test('CLI denies execution without explicit opt-in',()=>{
 const file=fileURLToPath(new URL('../ops/test-v4/v4-uat52-exact-sha-preflight.mjs',import.meta.url));
 const r=spawnSync(process.execPath,[file,sha],{env:{PATH:process.env.PATH},encoding:'utf8',timeout:10000});
 assert.equal(r.status,1);assert.match(r.stderr,/opt-in/);
});
