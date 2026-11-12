/**
 * Read-only loopback authorization sentinel for the ALREADY deployed V4 API.
 * No credentials, response bodies, mutation methods, database access, remote
 * destinations, PHI/PII logging or release attestation. This is not UAT.
 *
 * Opt-in: CAREPOINT_V4_READONLY_ANON_PROBE=1
 * Run with Node 22; exact target is hard-restricted to 127.0.0.1:4400.
 */
import {pathToFileURL} from 'node:url';

export const SENSITIVE_GET_PATHS=Object.freeze([
  '/api/v1/patient/context',
  '/api/v1/patient/dependents',
  '/api/v1/admin/patients',
  '/api/v1/provider/jobs',
  '/api/v1/clinical/timeline',
  '/api/v1/clinical/patients/roster',
  '/api/v1/admin/transport/report-runs',
  '/api/v1/provider/work-queue',
]);

export function targetForProbe(env=process.env){
  if(env.CAREPOINT_V4_READONLY_ANON_PROBE!=='1'){
    throw new Error('Explicit read-only anonymous V4 opt-in required.');
  }
  const raw=env.CAREPOINT_V4_PROBE_BASE_URL??'http://127.0.0.1:4400';
  let target;
  try{target=new URL(raw);}
  catch{throw new Error('Read-only probe target must be exactly http://127.0.0.1:4400/.');}
  if(target.href!=='http://127.0.0.1:4400/'){
    throw new Error('Read-only probe target must be exactly http://127.0.0.1:4400/.');
  }
  return target;
}

export async function probeAnonymousGate(env=process.env,fetchImpl=fetch){
  const target=targetForProbe(env);
  const startedAt=new Date().toISOString();
  const results=[];
  for(const path of ['/api/v1/health',...SENSITIVE_GET_PATHS]){
    const destination=new URL(path,target);
    const response=await fetchImpl(destination,{
      method:'GET',redirect:'manual',
      headers:{Accept:'application/json','Cache-Control':'no-store'},
      signal:AbortSignal.timeout(5000),
    });
    // Do not read or preserve health, clinical, patient or error bodies.
    await response.body?.cancel().catch(()=>{});
    const expected=path==='/api/v1/health'?200:401;
    results.push({path,expected,observed:response.status});
    if(response.status!==expected){
      throw new Error(`Fail closed: ${path} expected ${expected} observed ${response.status}.`);
    }
  }
  return {
    status:'CPV4_READONLY_ANON_AUTHZ_PASS',
    startedAt,finishedAt:new Date().toISOString(),
    target:'http://127.0.0.1:4400',
    healthChecks:1,protectedGetChecks:SENSITIVE_GET_PATHS.length,
    results,
    exactDeployedSourceSha:'NOT_ATTESTED',
    authenticatedUatExecuted:false,
    negativeMatrixCasePasses:0,
    primaryReadyEstablished:false,
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{console.log(JSON.stringify(await probeAnonymousGate()));}
  catch(error){console.error('CPV4_READONLY_ANON_AUTHZ_FAILED '+String(error.message));process.exitCode=1;}
}
