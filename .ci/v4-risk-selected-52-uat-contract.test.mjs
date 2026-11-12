import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateRiskSelected52} from './v4-risk-selected-52-uat-contract.mjs';
const manifest=JSON.parse(readFileSync(new URL('../docs/testing/v4-risk-selected-52-revalidation.json',import.meta.url),'utf8'));
const history=readFileSync(new URL('../ops/test-v4/UAT_PAGE_BY_PAGE.md',import.meta.url),'utf8');
const negative=JSON.parse(readFileSync(new URL('../docs/testing/v4-negative-regression-inventory.json',import.meta.url),'utf8'));
const valid=()=>structuredClone(manifest);
test('52 risk-selected case IDs from historical 90 and six domain counts validated',()=>{
 const r=validateRiskSelected52();assert.deepEqual([r.selected,r.deferredHistorical,r.historicalPassPreserved],
 [52,38,90]);assert.equal(r.criticalP0,25);
});
test('historical PASS and new candidate NOT_RUN remain separate',()=>{
 const r=validateRiskSelected52();assert.equal(r.casePassesOnCandidate,0);assert.equal(r.primaryReady,false);
});
test('38 negative tests with 15 policy blockers are not merged with the selected 52',()=>{
 const r=validateRiskSelected52();assert.equal(r.negativeCasesSeparate,38);assert.equal(r.policyDependentNegative,15);
});
test('reject missing or duplicated case or reordered mandatory gate',()=>{
 const v=valid();v.selectedCases.splice(3,1);assert.throws(()=>validateRiskSelected52(v),/distribution/);
 const w=valid();w.selectedCases[2]={...w.selectedCases[1]};assert.throws(()=>validateRiskSelected52(w),/selection/);
 const x=valid();[x.selectedCases[3],x.selectedCases[4]]=[x.selectedCases[4],x.selectedCases[3]];
 assert.throws(()=>validateRiskSelected52(x),/selection/);
});
test('reject any fabricated new PASS or false source/runtime evidence',()=>{
 for(const [key,value] of [['candidateStatus','PASS'],['executedAt','2026-11-13T01:30:00Z'],
  ['evidence','invented.png'],['testedServedSha',manifest.targetCandidateSha],
  ['tester','not-an-actual-operator']]){
   const x=valid();x.selectedCases[0][key]=value;
   assert.throws(()=>validateRiskSelected52(x),/prematurely approved/);
 }
 for(const [key,value] of [['executionStatus','PASS'],['authenticatedUatExecuted',true],
   ['clinicalUatExecuted',true],['releaseAccepted',true],['primaryReady',true]]){
   const x=valid();x[key]=value;assert.throws(()=>validateRiskSelected52(x),/not UAT/);
 }
});
test('reject altered historical names/expectations/status and lost deferred cases',()=>{
 const x=valid();x.selectedCases[8].legacyExpected='unverified override';
 assert.throws(()=>validateRiskSelected52(x),/provenance altered/);
 const y=valid();y.retainedBacklogCases[0].selectionStatus='OMITTED';
 assert.throws(()=>validateRiskSelected52(y),/lost or altered/);
 const z=history.replace('| TRN-UAT-019 |','| TRN-UAT-018 |');
 assert.throws(()=>validateRiskSelected52(valid(),z,negative),/Duplicate/);
});
test('reject policy inventory modifications and unsupported selection schema',()=>{
 const x=valid();x.separateNegativeMatrix.count=0;assert.throws(()=>validateRiskSelected52(x));
 const y=valid();y.schemaVersion=0;assert.throws(()=>validateRiskSelected52(y));
 const n=structuredClone(negative);n.cases.pop();
 assert.throws(()=>validateRiskSelected52(valid(),history,n),/Separate/);
});
