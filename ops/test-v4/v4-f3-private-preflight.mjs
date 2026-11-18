/**
 * Read-only selected F3 private UAT infrastructure preflight.
 * Does not authenticate, mutate data, run clinical UAT or mark cases PASS.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const F3_SHA='f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e';
export const DEFINITION_SHA='49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6';
export const PORTS=Object.freeze({api:18780,admin:18781,patient:18782,doctor:18783,provider:18784,transport:18785});
export const CHECKS=Object.freeze([
  ['api','/api/v1/health',200],
  ['api','/api/v1/health/ready',200],
  ['admin','/login',200],
  ['patient','/',200],
  ['doctor','/',200],
  ['provider','/',200],
  ['transport','/',200],
]);
const sha=body=>createHash('sha256').update(body).digest('hex');

export function assertInput({env,target}){
  assert.equal(env.CPV4_F3_PRIVATE_PREFLIGHT,'1','Explicit CPV4_F3_PRIVATE_PREFLIGHT=1 opt-in required');
  assert.equal(target.schema,'carepoint-v4-d002-selected-f3-execution-target-v1');
  assert.equal(target.selectedPrivateTargetSha,F3_SHA);
  assert.equal(target.definitionSha256,DEFINITION_SHA);
  assert.equal(target.scope,'USER_APPROVED_D002_OPTION_A_PRIVATE_ISOLATED_ONLY');
  assert.equal(target.counts.cases,52);
  assert.equal(target.counts.clinicalUatAcceptedPass,0);
  assert.equal(target.independentGates.productionReleaseApproved,false);
  assert.deepEqual(target.selectedPrivatePorts,PORTS,'Unexpected loopback port assignment');
  if(env.CPV4_F3_PRIVATE_BASE_URL){
    assert.equal(env.CPV4_F3_PRIVATE_BASE_URL,'http://127.0.0.1:18780/','Private preflight cannot be pointed at another runtime');
  }
}

export async function runPreflight({env=process.env,target,fetchImpl=fetch,now=()=>new Date().toISOString()}){
  assertInput({env,target});
  const results=[];
  for(const [service,path,expectedStatus] of CHECKS){
    const url=new URL(path,'http://127.0.0.1:'+PORTS[service]+'/');
    const response=await fetchImpl(url,{
      method:'GET',redirect:'manual',
      headers:{Accept:'application/json,text/html;q=0.9','Cache-Control':'no-store'},
      signal:AbortSignal.timeout(6000),
    });
    if(response.status!==expectedStatus)throw new Error(service+' HTTP status '+response.status+' expected '+expectedStatus);
    const body=Buffer.from(await response.arrayBuffer());
    if(body.length<2||body.length>1024*1024)throw new Error(service+' returned an invalid response body size');
    const result={service,path,httpStatus:response.status,responseSha256:sha(body)};
    if(service==='api'&&path==='/api/v1/health'){
      const payload=JSON.parse(body.toString('utf8'));
      if(payload?.release?.sha!==F3_SHA)throw new Error('SELECTED_F3_RUNTIME_SHA_MISMATCH');
      result.servedSha=payload.release.sha;
    }
    results.push(result);
  }
  const observedAtUtc=now();
  assert.match(observedAtUtc,/^2026-11-18T\d\d:\d\d:\d\d(?:\.\d+)?Z$/);
  return {
    schema:'carepoint-v4-selected-f3-private-readonly-preflight-v1',
    result:'INFRASTRUCTURE_PRECHECK_PASS_NOT_CLINICAL_UAT',
    observedAtUtc,
    selectedPrivateSha:F3_SHA,
    canonicalDefinitionSha256:DEFINITION_SHA,
    sourceTargetSha256:sha(Buffer.from(JSON.stringify(target))),
    checksPassed:results.length,
    checksTotal:CHECKS.length,
    checks:results,
    limitations:{
      apiReleaseIdentityVerified:true,
      frontendBundleIdentityVerified:false,
      authenticatedClinicalUatExecuted:false,
      clinicalUatAcceptedPass:0,
      independentReviewerAssigned:false,
      primaryReady:false,
      productionDeploymentAuthorized:false,
    },
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [targetPath,outputPath]=process.argv.slice(2);
  if(!targetPath||!outputPath){
    console.error('Usage: CPV4_F3_PRIVATE_PREFLIGHT=1 node v4-f3-private-preflight.mjs D002_TARGET.json OUTPUT.json');
    process.exitCode=2;
  }else{
    try{
      const report=await runPreflight({target:JSON.parse(readFileSync(targetPath,'utf8'))});
      writeFileSync(outputPath,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o644});
      console.log(JSON.stringify({result:report.result,servedSha:report.selectedPrivateSha,
        checksPassed:report.checksPassed,clinicalUatPass:0,primaryReady:false}));
    }catch(e){console.error('PRIVATE_F3_PREFLIGHT_BLOCKED:',e.message);process.exitCode=1}
  }
}
