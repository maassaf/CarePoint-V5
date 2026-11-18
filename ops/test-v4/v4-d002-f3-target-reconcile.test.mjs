import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {reconcileTarget,F3,DEFINITION,APPROVAL} from './v4-d002-f3-target-reconcile.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const mergedPath=join(root,'v4-uat52-canonical-approved-20261118.json');
const approvedPath=existsSync(mergedPath)?mergedPath:process.env.CPV4_APPROVED_MANIFEST;
if(!approvedPath)throw Error('Approved D001 manifest required (merge D001 first or provide CPV4_APPROVED_MANIFEST)');
const approved=JSON.parse(readFileSync(approvedPath,'utf8'));

function fixture(){
  return {
    approved:structuredClone(approved),
    plan:{
      schema:'cpv4-option-b-uat52-execution-plan-v1',
      decision:'OPTION_B_52_ONLY_FOR_UAT_CLOSURE',executionStatus:'NOT_STARTED',
      executedPassCount:0,candidateApiSha:'36e92aff1e63195c8146eeabd7abab5c784ee774',
      selectedCases:approved.cases.map(c=>({caseId:c.id})),
    },
    selectedF3:{
      schema:'carepoint-v4-f3-selected-private-attestation-v1',
      candidateSelectedByUser:true,candidateSha:F3,api:{servedSha:F3},
      selectedUatCount:52,publiclyExposed:false,loopbackPorts:{api:18780,admin:18781},
    },
    richF3:{
      schema:'carepoint-v4-selected-f3-rich-private-integration-v1',
      selectedCandidateSha:F3,apiReleaseSha:F3,clinicalUat52Passed:0,
      primaryReady:false,publiclyExposed:false,
    },
    integrated:{
      schema:'carepoint-v4-f3-integrated-review-snapshot-v1',
      originalSelectedCandidateSha:F3,
      integratedTechnicalCandidateSha:'afb3c8fac2b21a2c766f6de000c9de77a8fa7d8c',
      integratedCandidateIsUserApproved:false,clinicalUatVerifiedPass:0,
    },
    observedAtUtc:'2026-11-18T01:15:00Z',
  };
}
test('approved 52 case definitions remain intact when targeting selected F3',()=>{
  const result=reconcileTarget(fixture());
  assert.equal(result.definitionSha256,DEFINITION);
  assert.equal(result.approvalReference,APPROVAL);
  assert.equal(result.selectedPrivateTargetSha,F3);
  assert.equal(result.counts.cases,52);
  assert.equal(result.counts.application,48);
  assert.equal(result.counts.environment,4);
  assert.equal(result.counts.clinicalUatAcceptedPass,0);
  assert.equal(result.cases.filter(x=>x.executionStatus==='NOT_RUN').length,52);
  assert.equal(result.independentGates.primaryReady,false);
});
test('original planning SHA is not misrepresented as the user-selected F3',()=>{
  const result=reconcileTarget(fixture());
  assert.notEqual(result.sourcePlanningSha,result.selectedPrivateTargetSha);
  assert.ok(result.scope.includes('PRIVATE_ISOLATED'));
});
test('serving another private SHA cannot impersonate selected F3',()=>{
  const x=fixture();x.selectedF3.api.servedSha='a'.repeat(40);
  assert.throws(()=>reconcileTarget(x));
});
test('unapproved integrated candidate cannot be used as selected F3',()=>{
  const x=fixture();x.integrated.integratedCandidateIsUserApproved=true;
  assert.throws(()=>reconcileTarget(x));
});
test('a stale or changed UAT case ID fails reconciliation',()=>{
  const x=fixture();x.plan.selectedCases[0].caseId='UNACCOUNTED';
  assert.throws(()=>reconcileTarget(x),/identifiers/);
});
test('technical observations with clinical PASS cannot be silently carried into new UAT',()=>{
  const x=fixture();x.richF3.clinicalUat52Passed=1;
  assert.throws(()=>reconcileTarget(x));
});
test('unapproved or publicly exposed F3 candidates are rejected',()=>{
  const x=fixture();x.selectedF3.candidateSelectedByUser=false;
  assert.throws(()=>reconcileTarget(x));
  const y=fixture();y.selectedF3.publiclyExposed=true;
  assert.throws(()=>reconcileTarget(y));
});
test('approved case text cannot be tampered with while preserving its definition SHA',()=>{
  const x=fixture();x.approved.cases[0].expected+=' malicious change';
  assert.throws(()=>reconcileTarget(x));
});
