/**
 * Read-only binding of the approved D001 case catalog to the user-selected D002
 * private F3 execution target. Never approves a UAT result or deploys software.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export const F3='f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e';
export const DEFINITION='49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6';
export const APPROVAL='CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c';

export function reconcileTarget({approved,plan,selectedF3,richF3,integrated,sourceSha256={},observedAtUtc}) {
  assert.equal(approved.approved,true,'D001 catalog must be owner-approved');
  assert.equal(approved.approvalReference,APPROVAL);
  assert.equal(approved.definitionSha,DEFINITION);
  assert.equal(digest(Buffer.from(JSON.stringify(approved.cases))),DEFINITION);
  assert.equal(approved.cases.length,52);
  assert.equal(new Set(approved.cases.map(c=>c.id)).size,52);
  assert.equal(approved.cases.filter(c=>c.route==='environmentChecks').length,4);
  assert.equal(approved.cases.filter(c=>c.route==='uatCases').length,48);
  assert.equal(plan.schema,'cpv4-option-b-uat52-execution-plan-v1');
  assert.equal(plan.decision,'OPTION_B_52_ONLY_FOR_UAT_CLOSURE');
  assert.equal(plan.executionStatus,'NOT_STARTED');
  assert.equal(plan.executedPassCount,0);
  assert.equal(plan.selectedCases.length,52);
  assert.deepEqual(new Set(plan.selectedCases.map(c=>c.caseId)),new Set(approved.cases.map(c=>c.id)),'UAT case identifiers must not be changed');
  assert.equal(selectedF3.schema,'carepoint-v4-f3-selected-private-attestation-v1');
  assert.equal(selectedF3.candidateSelectedByUser,true);
  assert.equal(selectedF3.candidateSha,F3);
  assert.equal(selectedF3.api.servedSha,F3);
  assert.equal(selectedF3.selectedUatCount,52);
  assert.equal(selectedF3.publiclyExposed,false);
  assert.equal(richF3.schema,'carepoint-v4-selected-f3-rich-private-integration-v1');
  assert.equal(richF3.selectedCandidateSha,F3);
  assert.equal(richF3.apiReleaseSha,F3);
  assert.equal(richF3.clinicalUat52Passed,0);
  assert.equal(richF3.primaryReady,false);
  assert.equal(richF3.publiclyExposed,false);
  assert.equal(integrated.schema,'carepoint-v4-f3-integrated-review-snapshot-v1');
  assert.equal(integrated.originalSelectedCandidateSha,F3);
  assert.equal(integrated.integratedCandidateIsUserApproved,false);
  assert.equal(integrated.clinicalUatVerifiedPass,0);
  assert.match(observedAtUtc,/^2026-11-18T\d\d:\d\d:\d\d(?:\.\d+)?Z$/);
  const cases=approved.cases.map(c=>({
    id:c.id,
    sourceCollection:c.route,
    expected:c.expected,
    targetApiSha:F3,
    executionStatus:'NOT_RUN',
    acceptedUatPass:false,
    evidenceIds:[],
  }));
  return {
    schema:'carepoint-v4-d002-selected-f3-execution-target-v1',
    status:'TARGET_PINNED_CLINICAL_UAT_NOT_EXECUTED',
    observedAtUtc,
    approvalReference:APPROVAL,
    definitionSha256:DEFINITION,
    sourcePlanningSha:plan.candidateApiSha,
    selectedPrivateTargetSha:F3,
    integratedUnapprovedCandidateSha:integrated.integratedTechnicalCandidateSha,
    selectedPrivatePorts:selectedF3.loopbackPorts,
    scope:'USER_APPROVED_D002_OPTION_A_PRIVATE_ISOLATED_ONLY',
    sourceSha256,
    counts:{cases:52,application:48,environment:4,originalBacklogExcluded:38,clinicalUatAcceptedPass:0},
    independentGates:{
      technicalIdentityMatchesSelectedF3:true,
      browserClinicalUatExecuted:false,
      independentCodeReviewComplete:false,
      securityAcceptanceComplete:false,
      publicRuntimeSwitched:false,
      primaryReady:false,
      productionReleaseApproved:false,
    },
    cases,
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [approvedPath,planPath,selectedPath,richPath,integratedPath,outputPath]=process.argv.slice(2);
  if(![approvedPath,planPath,selectedPath,richPath,integratedPath,outputPath].every(Boolean)){
    console.error('Usage: node v4-d002-f3-target-reconcile.mjs APPROVED52 PLAN SELECTED_F3 RICH_F3 INTEGRATED_F3 OUTPUT');
    process.exitCode=2;
  }else{
    try{
      const items={approved:approvedPath,plan:planPath,selectedF3:selectedPath,richF3:richPath,integrated:integratedPath};
      const input={},sourceSha256={};
      for(const [key,path] of Object.entries(items)){
        const bytes=readFileSync(path);sourceSha256[key]=digest(bytes);input[key]=JSON.parse(bytes);
      }
      const result=reconcileTarget({...input,sourceSha256,observedAtUtc:new Date().toISOString()});
      writeFileSync(outputPath,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o644});
      console.log(JSON.stringify({status:result.status,selectedTarget:result.selectedPrivateTargetSha,
        sourcePlanningSha:result.sourcePlanningSha,cases:result.counts.cases,clinicalPass:0}));
    }catch(err){console.error('D002_F3_TARGET_BLOCKED:',err.message);process.exitCode=1;}
  }
}
