/**
 * Scope-limited explicit user authorization record for canonical 52 definitions.
 * No live database, server, credential, deployment, clinical UAT, or release changes.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const DIGEST = '49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6';
const APPROVAL_REF = 'CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c';
const SCOPE_DECISION = 'OPTION_B_52_ONLY_FOR_UAT_CLOSURE';

export function buildApprovedDefinition({proposal,review,crosswalk,execution,siteSeedBytes,crosswalkBytes,executionBytes,approvedAt}) {
  assert.equal(proposal.schema,'carepoint-v4-canonical52-proposal-v1');
  assert.equal(proposal.definitionSha,DIGEST,'The explicit authorization covers this exact definition SHA only');
  assert.equal(proposal.approved,false,'Do not overwrite an approved proposal');
  assert.equal(review.schema,'carepoint-v4-canonical52-label-review-v1');
  assert.equal(review.definitionSha,DIGEST);
  assert.equal(crosswalk.schema,'carepoint-v4-d001-crosswalk-proposal-v1');
  assert.equal(crosswalk.candidateSha,proposal.candidateApiSha);
  assert.equal(execution.schema,'cpv4-option-b-uat52-execution-plan-v1');
  assert.equal(execution.decision,SCOPE_DECISION);
  assert.equal(execution.candidateApiSha,proposal.candidateApiSha);
  assert.equal(execution.executedPassCount,0);
  assert.equal(execution.approvedCanonicalDefinitions,false);
  for(const [name,bytes] of Object.entries({crosswalk:crosswalkBytes,execution:executionBytes,siteSeed:siteSeedBytes})){
    assert.equal(sha256(bytes),proposal.sourceSha256[name],name+' source drift');
  }
  assert.equal(sha256(Buffer.from(JSON.stringify(proposal.cases),'utf8')),DIGEST);
  assert.equal(proposal.cases.length,52);
  assert.equal(new Set(proposal.cases.map(x=>x.id)).size,52);
  assert.equal(proposal.cases.filter(x=>x.route==='environmentChecks').length,4);
  assert.equal(proposal.cases.filter(x=>x.route==='uatCases').length,48);
  assert.equal(review.counts.selectedCases,52);
  assert.equal(review.counts.retainedBacklog,38);
  assert.equal(review.counts.selectedLabelDifferences,3);
  assert.equal(review.counts.retainedLabelDifferences,5);
  const selected=crosswalk.rows.filter(x=>x.selection==='SELECTED_CANDIDATE');
  const retained=crosswalk.rows.filter(x=>x.selection==='RETAINED_BACKLOG');
  assert.equal(selected.length,52);
  assert.equal(retained.length,38);
  assert.deepEqual(new Set(proposal.cases.map(x=>x.id)),new Set(selected.map(x=>x.id)));
  assert.match(approvedAt,/^2026-11-18T\d\d:\d\d:\d\d(?:\.\d+)?Z$/);
  const canonical52={
    status:'APPROVED_LOCAL_ATTESTATION',
    approved:true,
    approvedBy:'project-owner (explicit chat decision)',
    approvalReference:APPROVAL_REF,
    approvedAt,
    definitionSha:DIGEST,
    cases:proposal.cases,
  };
  const receipt={
    schema:'carepoint-v4-d001-canonical52-chat-approval-record-v1',
    status:'APPROVED_DEFINITIONS_ONLY',
    reference:APPROVAL_REF,
    approvedAt,
    approvalProvenance:{
      source:'user statement in current CarePoint-V4 conversation',
      exactText:'A aprobado',
      scope:'Option A — final definitions and case mappings for selected 52',
      independentSignature:false,
      cryptographicallyAuthenticatedSigner:false,
    },
    candidateApiSha:proposal.candidateApiSha,
    canonicalDefinitionSha256:DIGEST,
    sourceSha256:proposal.sourceSha256,
    counts:{selected:52,application:48,environment:4,retainedBacklog:38,selectedLabelDifferences:3,retainedLabelDifferences:5},
    guardrails:{
      scopeDecision:SCOPE_DECISION,
      clinicalUatPassAccepted:0,
      clinicalUatExecuted:false,
      servedRuntimeShaAccepted:false,
      releaseAuthorized:false,
      candidateReplacementAuthorized:false,
      primaryReady:false,
      productionDeploymentAuthorized:false,
    },
  };
  return {canonical52,receipt};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [proposalPath,reviewPath,crosswalkPath,executionPath,siteSeedPath,approvedPath,receiptPath]=process.argv.slice(2);
  if(![proposalPath,reviewPath,crosswalkPath,executionPath,siteSeedPath,approvedPath,receiptPath].every(Boolean)){
    console.error('Usage: node v4-uat52-register-chat-approval.mjs PROPOSAL REVIEW CROSSWALK EXECUTION SITE_SEED APPROVED_OUTPUT RECEIPT_OUTPUT');
    process.exitCode=2;
  }else{
    try{
      const crosswalkBytes=readFileSync(crosswalkPath),executionBytes=readFileSync(executionPath),siteSeedBytes=readFileSync(siteSeedPath);
      const {canonical52,receipt}=buildApprovedDefinition({
        proposal:JSON.parse(readFileSync(proposalPath,'utf8')),
        review:JSON.parse(readFileSync(reviewPath,'utf8')),
        crosswalk:JSON.parse(crosswalkBytes),
        execution:JSON.parse(executionBytes),
        crosswalkBytes,executionBytes,siteSeedBytes,
        approvedAt:new Date().toISOString(),
      });
      writeFileSync(approvedPath,JSON.stringify(canonical52,null,2)+'\n',{flag:'wx',mode:0o644});
      writeFileSync(receiptPath,JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o644});
      console.log(JSON.stringify({status:receipt.status,reference:receipt.reference,definitionSha:canonical52.definitionSha,
        selected:canonical52.cases.length,environment:receipt.counts.environment,uatPass:0,releaseAuthorized:false}));
    }catch(err){console.error('APPROVAL_RECORD_BLOCKED:',err.message);process.exitCode=1;}
  }
}
