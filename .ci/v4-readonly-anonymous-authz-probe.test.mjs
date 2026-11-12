import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {SENSITIVE_GET_PATHS,targetForProbe,probeAnonymousGate} from '../ops/test-v4/readonly-anonymous-authz-probe.mjs';
const file=fileURLToPath(new URL('../ops/test-v4/readonly-anonymous-authz-probe.mjs',import.meta.url));
const exact=[
  '/api/v1/patient/context',
  '/api/v1/patient/dependents',
  '/api/v1/admin/patients',
  '/api/v1/provider/jobs',
  '/api/v1/clinical/timeline',
  '/api/v1/clinical/patients/roster',
  '/api/v1/admin/transport/report-runs',
  '/api/v1/provider/work-queue',
];
const yes={CAREPOINT_V4_READONLY_ANON_PROBE:'1'};

test('V4 anonymous sentinel keeps exactly eight known sensitive GET routes',()=>{
  assert.deepEqual(SENSITIVE_GET_PATHS,exact);
  assert.equal(new Set(SENSITIVE_GET_PATHS).size,8);
  assert.ok(SENSITIVE_GET_PATHS.every(path=>path.startsWith('/api/v1/')));
});

test('V4 sentinel rejects missing explicit opt-in before any HTTP request',()=>{
  assert.throws(()=>targetForProbe({}),/opt-in/);
  assert.throws(()=>targetForProbe({CAREPOINT_V4_READONLY_ANON_PROBE:'true'}),/opt-in/);
});

for(const bad of [
  'https://127.0.0.1:4400','http://localhost:4400','http://127.0.0.1:4300',
  'http://127.0.0.1:4401','http://0.0.0.0:4400','http://127.0.0.1:4400/api/v1',
  'http://127.0.0.1:4400/?query=1','http://127.0.0.1:4400/#hash',
  'http://user:pass@127.0.0.1:4400','http://127.0.0.1:4400.evil.invalid',
  'https://public.example.invalid'
]){
  test('V4 sentinel denies unapproved host/port/protocol: '+bad,()=>{
    assert.throws(()=>targetForProbe({...yes,CAREPOINT_V4_PROBE_BASE_URL:bad}),/exactly/);
  });
}

test('V4 sentinel performs GET-only 200 health and eight 401, discards bodies',async()=>{
  const calls=[];
  const fake=async(url,opts)=>{
    calls.push({url:url.href,method:opts.method,redirect:opts.redirect,headers:opts.headers});
    return {status:url.pathname==='/api/v1/health'?200:401,body:{cancel:async()=>{}}};
  };
  const result=await probeAnonymousGate(yes,fake);
  assert.equal(result.status,'CPV4_READONLY_ANON_AUTHZ_PASS');
  assert.equal(calls.length,9);
  assert.ok(calls.every(x=>x.method==='GET'&&x.redirect==='manual'&&x.url.startsWith('http://127.0.0.1:4400/api/v1/')));
  assert.equal(result.exactDeployedSourceSha,'NOT_ATTESTED');
  assert.equal(result.negativeMatrixCasePasses,0);
  assert.equal(result.authenticatedUatExecuted,false);
  assert.equal(result.primaryReadyEstablished,false);
});

test('V4 sentinel fails closed on 200 from any one protected route',async()=>{
  const fake=async(url)=>({status:url.pathname==='/api/v1/patient/dependents'?200:url.pathname==='/api/v1/health'?200:401,body:{cancel:async()=>{}}});
  await assert.rejects(probeAnonymousGate(yes,fake),/Fail closed/);
});

test('V4 sentinel CLI refuses missing opt-in without making network calls',()=>{
  const result=spawnSync(process.execPath,[file],{env:{PATH:process.env.PATH},encoding:'utf8',timeout:10000});
  assert.equal(result.status,1);
  assert.match(result.stderr,/opt-in/);
});
