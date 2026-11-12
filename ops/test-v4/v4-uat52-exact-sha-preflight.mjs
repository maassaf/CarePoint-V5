/*
 * Read-only exact-release-identity gate before any 52-case authenticated UAT.
 * This is not a UAT case execution. It never authenticates, mutates, or
 * contacts any service except the exact approved V4 loopback port.
 */
import {pathToFileURL} from 'node:url';

const origin='http://127.0.0.1:4400';
const shaPattern=/^[0-9a-f]{40}$/;
export function assertUat52PreflightInput(env,expectedSha){
  if(env.CAREPOINT_V4_UAT52_PREFLIGHT!=='1')
    throw new Error('CAREPOINT_V4_UAT52_PREFLIGHT=1 explicit opt-in required');
  if(!shaPattern.test(expectedSha||''))
    throw new Error('An explicit 40-character lowercase candidate SHA is mandatory');
  const raw=env.CAREPOINT_V4_UAT52_BASE_URL||origin;
  let url;
  try{url=new URL(raw);}catch{throw new Error('Only exact V4 loopback URL is permitted');}
  if(url.href!==origin+'/'||url.username||url.password)
    throw new Error('Only exact V4 loopback URL is permitted');
  return url;
}
export async function runUat52Preflight({env=process.env,expectedSha,fetchImpl=fetch}={}){
  const base=assertUat52PreflightInput(env,expectedSha);
  const requestOptions={method:'GET',redirect:'manual',
    headers:{Accept:'application/json','Cache-Control':'no-store'},
    signal:AbortSignal.timeout(5000)};
  const response=await fetchImpl(new URL('/api/v1/health',base),requestOptions);
  if(response.status!==200)throw new Error('V4_HEALTH_UNEXPECTED_STATUS '+response.status);
  const data=await response.json();
  const observed=data?.release?.sha;
  if(typeof observed!=='string'||!shaPattern.test(observed))
    throw new Error('V4_DEPLOYED_SHA_NOT_ATTESTED');
  if(observed!==expectedSha)
    throw new Error('CANDIDATE_SHA_MISMATCH expected='+expectedSha+' served='+observed);
  const ready=await fetchImpl(new URL('/api/v1/health/ready',base),requestOptions);
  await ready.body?.cancel().catch(()=>{});
  if(ready.status!==200)throw new Error('V4_READINESS_UNEXPECTED_STATUS '+ready.status);
  return {status:'V4_UAT52_SOURCE_PRECHECK_PASS',servedSha:observed,
    expectedSha,readyStatus:ready.status,healthStatus:response.status,
    sourceIdentityAttestedForApiOnly:true,
    clientShaAttested:false,
    authenticatedUatExecuted:false,casePassCount:0,releaseAccepted:false,
    primaryReady:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    console.log(JSON.stringify(await runUat52Preflight({expectedSha:process.argv[2]})));
  }catch(error){
    console.error('V4_UAT52_PRECHECK_BLOCKED '+String(error?.message||error));
    process.exitCode=1;
  }
}
