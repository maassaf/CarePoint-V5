/**
 * Fail-closed, review-only reconciliation of existing CarePoint-V4 evidence.
 * No network access, no Site state mutation, no PASS or progress promotion.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {basename} from 'node:path';
import {pathToFileURL} from 'node:url';

const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
export const TRUSTED_SOURCE_SHA256=Object.freeze({
  regression:'61e6b99fe20f424bc489d9bff10a2d715bfefffeec1bed3d1f0c8c17d8b6c731',
  closeout:'b07de3fe6dc591c9503190a86b984e7907dd4c1d6c56e92ca7fbd2a609d190e0',
  f3:'61901d48f2cbbd8bd5e30aca709780e02082554aecf312b4e0f27dd2144d5b4c',
  worksheet:'eb9ef819a9348ea65afc4ca861d6250ac5a685861a87f39f15f4cf67b9a620fe',
});
export const TRUSTED_SITE_SEED_SHA256='9ea678c1ea9206c0fd1b3bc2b82cdf021330da8a01987b32aa31ce14cb9f22c9';
const DEFINITION='49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6';
const F3='f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e';
const SOURCE_TARGETS=Object.freeze({
  regression:{id:'backend:BAC-07.02',purpose:'Regression and CI technical evidence'},
  closeout:{id:'docs:DOC-03.02',purpose:'Site deployment and rollback evidence'},
  f3:{id:'backend:BAC-07.01',purpose:'Selected F3 private runtime API preflight'},
  worksheet:{id:'uat-agent:AGE-05.02',purpose:'Unexecuted 52-case UAT planning worksheet'},
});

export function parseSiteSeed(source){
  assert.ok(source.startsWith('window.CAREPOINT_SEED='));
  const data=JSON.parse(source.slice('window.CAREPOINT_SEED='.length).trim().replace(/;$/,''));
  assert.ok(Array.isArray(data.subtasks));
  return data;
}

function assertReports(reports){
  const r=reports.regression,d=reports.closeout,f=reports.f3,w=reports.worksheet;
  assert.equal(r.schema,'carepoint-v4-engineering-regression-evidence-v1');
  assert.equal(r.status,'ENGINEERING_TESTS_PASS_PENDING_INDEPENDENT_REVIEW');
  assert.equal(r.testsPassed,85);
  assert.equal(r.testsFailed,0);
  assert.equal(r.testFamilies,5);
  assert.equal(r.tests.length,5);
  assert.equal(r.tests.reduce((a,t)=>a+t.passCount,0),85);
  assert.ok(r.tests.every(t=>t.passCount===t.testCount&&t.result==='PASS'));
  assert.equal(r.limitations.independentReviewer,null);
  assert.equal(r.limitations.clinicalUatPassCredited,0);
  assert.equal(r.limitations.autoProgressIncrement,false);
  assert.equal(r.targetSubtask,SOURCE_TARGETS.regression.id);

  assert.equal(d.schema,'cpv4-site-v20-owner-authorized-deployment-attestation-v1');
  assert.equal(d.result,'DEPLOYED_AND_CATALOG_APPROVAL_AUDITED');
  assert.equal(d.scope,'CAREPOINT_V4_CLOSEOUT_SITE_ONLY');
  assert.equal(d.approval.definitionSha256,DEFINITION);
  assert.equal(d.storage.uatApplicationPass,0);
  assert.equal(d.storage.uatEnvironmentPass,0);
  assert.equal(d.gates.clinicalUat52Accepted,0);
  assert.equal(d.gates.primaryReady,false);
  assert.equal(d.gates.productionClinicalCutoverAuthorized,false);

  assert.equal(f.schema,'carepoint-v4-selected-f3-private-readonly-preflight-v1');
  assert.equal(f.result,'INFRASTRUCTURE_PRECHECK_PASS_NOT_CLINICAL_UAT');
  assert.equal(f.selectedPrivateSha,F3);
  assert.equal(f.canonicalDefinitionSha256,DEFINITION);
  assert.equal(f.checksPassed,7);
  assert.equal(f.checksTotal,7);
  assert.equal(f.checks.length,7);
  assert.ok(f.checks.every(c=>c.httpStatus===200&&/^[0-9a-f]{64}$/.test(c.responseSha256)));
  assert.equal(f.limitations.clinicalUatAcceptedPass,0);
  assert.equal(f.limitations.primaryReady,false);
  assert.equal(f.limitations.authenticatedClinicalUatExecuted,false);

  assert.equal(w.schema,'carepoint-v4-f3-uat52-execution-worksheet-v1');
  assert.equal(w.status,'PREPARED_NOT_EXECUTED');
  assert.equal(w.selectedF3ApiSha,F3);
  assert.equal(w.definitionSha256,DEFINITION);
  assert.equal(w.counts.total,52);
  assert.equal(w.counts.notRun,52);
  assert.equal(w.counts.acceptedUatPass,0);
  assert.equal(w.counts.crossEnvironmentReviewCases,2);
  assert.equal(w.cases.length,52);
  assert.ok(w.cases.every(c=>c.status==='NOT_RUN'&&c.acceptedClinicalUatPass===false&&c.evidence.length===0));
  assert.equal(w.gates.independentReviewerAssigned,false);
  assert.equal(w.gates.primaryReady,false);
}

export function buildEvidenceQueue({seed,reports,inputSha256={},observedAtUtc}){
  assertReports(reports);
  assert.match(observedAtUtc,/^2026-11-18T\d\d:\d\d:\d\d(?:\.\d+)?Z$/);
  const catalog=new Map(seed.subtasks.map(row=>[row.id,row]));
  assert.equal(catalog.size,seed.subtasks.length);
  const rows=Object.entries(SOURCE_TARGETS).map(([name,target])=>{
    const subtask=catalog.get(target.id);
    assert.ok(subtask,'Unknown Site subtask: '+target.id);
    assert.ok(['NOT_VERIFIED','HISTORICAL_ONLY'].includes(subtask.verification));
    assert.notEqual(subtask.status,'COMPLETE');
    assert.equal(typeof inputSha256[name],'string');
    assert.match(inputSha256[name],/^[0-9a-f]{64}$/);
    assert.equal(inputSha256[name],TRUSTED_SOURCE_SHA256[name],'Unreviewed input source digest: '+name);
    const report=reports[name];
    const evidenceType=name==='worksheet'?'PLANNING_NO_TEST_RUN':
      name==='closeout'?'OPERATIONAL_PROOF_UNREVIEWED':
      name==='f3'?'PRIVATE_API_PREFLIGHT_UNREVIEWED':'ENGINEERING_TEST_PASS_UNREVIEWED';
    return {
      id:'QUEUE-'+name.toUpperCase(),
      source:name,
      sourceSha256:inputSha256[name],
      sourceSchema:report.schema,
      targetSubtaskId:target.id,
      targetTitle:subtask.title,
      purpose:target.purpose,
      evidenceType,
      reviewState:'PENDING_INDEPENDENT_REVIEW',
      reviewer:null,
      relatedEnvironment:name==='f3'||name==='worksheet'?'F3_PRIVATE_LOOPBACK':
        name==='closeout'?'CLOSEOUT_SITE_V20':'CLOSEOUT_SITE_SYNTHETIC',
      sourceReportedPass:name==='regression'?85:name==='f3'?7:0,
      acceptedClinicalUatPass:0,
      updateProposal:{
        attachEvidenceAfterHashVerification:true,
        setVerified:false,
        setComplete:false,
        changeProgress:false,
        changeUatStatus:false,
        setPrimaryReady:false,
      },
    };
  });
  assert.equal(rows.length,4);
  assert.equal(new Set(rows.map(r=>r.targetSubtaskId)).size,4);
  assert.equal(rows.reduce((count,r)=>count+r.acceptedClinicalUatPass,0),0);
  return {
    schema:'carepoint-v4-technical-evidence-review-queue-v1',
    status:'DRAFT_QUEUE_NO_AUTOMATED_APPROVAL',
    observedAtUtc,
    canonicalDefinitionSha256:DEFINITION,
    selectedPrivateF3Sha:F3,
    sourceSha256:inputSha256,
    counts:{technicalSources:4,reviewPending:4,alreadyAcceptedClinicalPass:0,
      allowedAutomaticProgressChanges:0},
    constraints:{
      externalSourceMustBeHashVerified:true,
      sourceProvenanceRequired:true,
      reviewerMustBeIndependent:true,
      clinicalCasePassMustBeReviewedSeparately:true,
      autoUploadEnabled:false,
      autoVerifyEnabled:false,
      autoReleaseEnabled:false,
    },
    items:rows,
  };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [seedPath,regressionPath,closeoutPath,f3Path,worksheetPath,outputPath]=process.argv.slice(2);
  if(![seedPath,regressionPath,closeoutPath,f3Path,worksheetPath,outputPath].every(Boolean)){
    console.error('Usage: node v4-engineering-evidence-queue.mjs SITE_SEED regression.json closeout.json f3.json worksheet.json output.json');
    process.exitCode=2;
  }else{
    try {
      const names={regression:regressionPath,closeout:closeoutPath,f3:f3Path,worksheet:worksheetPath};
      const seedBytes=readFileSync(seedPath);
      assert.equal(sha256(seedBytes),TRUSTED_SITE_SEED_SHA256,'Site seed source drift requires renewed review');
      const inputBytes=Object.fromEntries(Object.entries(names).map(([name,path])=>[name,readFileSync(path)]));
      const inputSha256=Object.fromEntries(Object.entries(inputBytes).map(([name,bytes])=>[name,sha256(bytes)]));
      const reports=Object.fromEntries(Object.entries(inputBytes).map(([name,bytes])=>[name,JSON.parse(bytes)]));
      const queue=buildEvidenceQueue({seed:parseSiteSeed(seedBytes.toString('utf8')),
        reports,inputSha256,observedAtUtc:new Date().toISOString()});
      queue.seedSha256=sha256(seedBytes);
      queue.sourceFiles=Object.fromEntries(Object.entries(names).map(([name,path])=>[name,basename(path)]));
      writeFileSync(outputPath,JSON.stringify(queue,null,2)+'\n',{flag:'wx',mode:0o644});
      console.log(JSON.stringify({result:queue.status,items:queue.items.length,
        pendingReview:queue.counts.reviewPending,clinicalPass:0,autoProgress:0}));
    }catch(e){console.error('EVIDENCE_QUEUE_BLOCKED:',e.message);process.exitCode=1;}
  }
}
