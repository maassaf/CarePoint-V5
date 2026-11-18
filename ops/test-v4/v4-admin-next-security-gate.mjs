/**
 * Release-blocking source/lock Next.js version check for CarePoint-V4 Admin.
 * This is not a vulnerability scanner, npm audit, full code review, or runtime
 * attestation. No code changes or network requests occur.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const MIN_PATCH='16.4.5';
export const RECOMMENDED_TARGET='16.4.6';
export const ADVISORY='GHSA-mfr8-8qww-v76h';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export function parseVersion(value) {
  if(typeof value!=='string'||!/^16\.\d+\.\d+$/.test(value))return null;
  const parts=value.split('.').map(Number);
  if(parts.some(n=>!Number.isSafeInteger(n)||n<0))return null;
  return parts;
}
export function atLeast(version,floor){
  const a=parseVersion(version),b=parseVersion(floor);
  if(!a||!b)return false;
  for(let i=0;i<3;i++){
    if(a[i]>b[i])return true;
    if(a[i]<b[i])return false;
  }
  return true;
}

export function assessSource({manifest,lock,sourceSha256={},observedAtUtc}) {
  assert.equal(manifest.name,'@carepoint/admin');
  assert.equal(lock.lockfileVersion,3);
  assert.match(observedAtUtc,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
  const requested=manifest.dependencies?.next;
  const workspace=lock.packages?.['apps/admin']?.dependencies?.next;
  const resolutions=Object.entries(lock.packages??{})
    .filter(([path])=>path==='node_modules/next'||path==='apps/admin/node_modules/next');
  const uniqueResolution=resolutions.length===1;
  const [installedPath,installedEntry]=uniqueResolution?resolutions[0]:[null,null];
  const installed=installedEntry?.version;
  const sane=Boolean(parseVersion(requested)&&parseVersion(workspace)&&parseVersion(installed));
  const synchronized=uniqueResolution&&sane&&requested===workspace&&workspace===installed;
  const patched=synchronized&&atLeast(installed,MIN_PATCH);
  const reason=!uniqueResolution?'AMBIGUOUS_OR_MISSING_NEXT_RESOLUTION':
    !sane?'INVALID_OR_UNSUPPORTED_NEXT_VERSION':
    !synchronized?'MANIFEST_LOCK_MISMATCH':
    !patched?'BELOW_NOV_2026_PATCH_FLOOR':'SOURCE_VERSION_FLOOR_MET_PENDING_AUDIT';
  return {
    schema:'carepoint-v4-admin-next-security-gate-v1',
    observedAtUtc,
    result:patched?'SOURCE_VERSION_FLOOR_MET_PENDING_AUDIT':'SECURITY_SOURCE_GATE_BLOCKED',
    reason,
    application:'@carepoint/admin',
    advisoryReference:ADVISORY,
    advisoryUrl:'https://github.com/advisories/GHSA-mfr8-8qww-v76h',
    patchedVersionFloor:MIN_PATCH,
    recommendedIsolatedTarget:RECOMMENDED_TARGET,
    manifestNextVersion:requested??null,
    workspaceLockNextVersion:workspace??null,
    resolvedLockNextVersion:installed??null,
    resolvedLockNextPath:installedPath,
    manifestAndLockConsistent:synchronized,
    sourceVersionFloorMet:patched,
    sourceSha256,
    controls:{
      npmAuditCompleted:false,
      featureExploitabilityDetermined:false,
      isolatedBuildSucceeded:false,
      typedAndSecurityTestsSucceeded:false,
      deployedContainerVersionAttested:false,
      independentSecurityReviewCompleted:false,
      releaseEligible:false,
      productionDeploymentAuthorized:false,
      clinicalUatPass:0,
      primaryReady:false,
    },
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [manifestPath,lockPath,outputPath]=process.argv.slice(2);
  if(!manifestPath||!lockPath||!outputPath){
    console.error('Usage: node v4-admin-next-security-gate.mjs ADMIN_PACKAGE_JSON ROOT_PACKAGE_LOCK_JSON OUTPUT_JSON');
    process.exitCode=2;
  }else{
    try{
      const m=readFileSync(manifestPath),l=readFileSync(lockPath);
      const result=assessSource({manifest:JSON.parse(m),lock:JSON.parse(l),observedAtUtc:new Date().toISOString(),
        sourceSha256:{manifest:sha(m),lockfile:sha(l)}});
      writeFileSync(outputPath,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o644});
      console.log(JSON.stringify({result:result.result,next:result.resolvedLockNextVersion,
        recommended:result.recommendedIsolatedTarget,securityPassed:false,clinicalUatPass:0}));
    }catch(e){console.error('NEXT_SOURCE_GATE_ERROR:',e.message);process.exitCode=1;}
  }
}
