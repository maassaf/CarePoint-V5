/**
 * Prepare a conservative, immutable 52-case UAT execution worksheet.
 * Never fabricates PASS, bypasses reviewer acceptance, changes the approved
 * expected behavior, or conflates the private F3 and public V4 runtimes.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const F3='f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e';
export const DEF='49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6';
export const APPROVAL='CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const exactSet=(a,b)=>a.size===b.size&&[...a].every(x=>b.has(x));
const envScopes=Object.freeze({
  'UAT-0001':{
    target:'PUBLIC_API_4400_AND_SELECTED_PRIVATE_F3_18780',
    issue:'Approved expected behavior names port 4400, which is the public V4 API, not private F3.',
  },
  'UAT-0002':{
    target:'SELECTED_PRIVATE_F3_EXACT_RELEASE_IDENTITY',
    issue:'',
  },
  'UAT-0003':{
    target:'PUBLIC_SIX_V4_HTTPS_DOMAINS_NOT_PRIVATE_F3',
    issue:'Approved expected behavior requires public HTTPS domains; private F3 has no public TLS binding.',
  },
  'UAT-0004':{
    target:'V3_PROTECTED_REFERENCE_READ_ONLY',
    issue:'',
  },
});

export function buildWorksheet({approved,target,plan,sourceSha256={},observedAtUtc}){
  assert.equal(approved.approved,true);
  assert.equal(approved.approvalReference,APPROVAL);
  assert.equal(approved.definitionSha,DEF);
  assert.equal(sha256(Buffer.from(JSON.stringify(approved.cases))),DEF);
  assert.equal(approved.cases.length,52);
  assert.equal(target.schema,'carepoint-v4-d002-selected-f3-execution-target-v1');
  assert.equal(target.status,'TARGET_PINNED_CLINICAL_UAT_NOT_EXECUTED');
  assert.equal(target.approvalReference,APPROVAL);
  assert.equal(target.definitionSha256,DEF);
  assert.equal(target.selectedPrivateTargetSha,F3);
  assert.equal(target.counts.clinicalUatAcceptedPass,0);
  assert.equal(plan.schema,'cpv4-option-b-uat52-execution-plan-v1');
  assert.equal(plan.executionStatus,'NOT_STARTED');
  assert.equal(plan.executedPassCount,0);
  assert.equal(plan.decision,'OPTION_B_52_ONLY_FOR_UAT_CLOSURE');
  assert.equal(plan.candidateApiSha,target.sourcePlanningSha);
  assert.notEqual(plan.candidateApiSha,F3,'Never treat the old public planning baseline as selected F3');
  assert.match(observedAtUtc,/^2026-11-18T\d\d:\d\d:\d\d(?:\.\d+)?Z$/);
  const ids=new Set(approved.cases.map(x=>x.id));
  assert.equal(ids.size,52);
  assert.ok(exactSet(ids,new Set(target.cases.map(x=>x.id))));
  assert.ok(exactSet(ids,new Set(plan.selectedCases.map(x=>x.caseId))));
  const byId=new Map(approved.cases.map(x=>[x.id,x]));
  const targetById=new Map(target.cases.map(x=>[x.id,x]));
  assert.equal(targetById.size,52);
  const rows=plan.selectedCases.map(item=>{
    const def=byId.get(item.caseId),binding=targetById.get(item.caseId);
    assert.ok(def&&binding);
    assert.equal(binding.expected,def.expected,'No silent change to expected behavior');
    assert.equal(item.historicalExpected,def.expected,'Planning expected behavior drift');
    assert.equal(binding.targetApiSha,F3);
    assert.equal(binding.executionStatus,'NOT_RUN');
    assert.equal(binding.acceptedUatPass,false);
    assert.deepEqual(binding.evidenceIds,[]);
    assert.equal(binding.sourceCollection,def.route);
    assert.equal(item.selectedUatScope,'B_52_CASES');
    assert.equal(item.dependencyOrigin,'PLANNING_PROPOSAL');
    const isEnvironment=def.route==='environmentChecks';
    const scope=isEnvironment?envScopes[def.id]:null;
    assert.ok(!isEnvironment||scope,'Unclassified environmental prerequisite');
    assert.ok(isEnvironment||item.area!=='environment');
    const highRisk=isEnvironment&&Boolean(scope.issue);
    return {
      id:def.id,
      area:item.area,
      priority:item.priority,
      page:item.page,
      expected:def.expected,
      sourceCollection:def.route,
      privateApiTargetSha:F3,
      testTarget:scope?.target||'SELECTED_PRIVATE_F3_APPLICATION',
      scopeReview:highRisk?'CROSS_ENVIRONMENT_PROOF_REQUIRES_REVIEW':'STANDARD_INDEPENDENT_EVIDENCE_REQUIRED',
      scopeCaveat:scope?.issue||'',
      lane:item.parallelLane,
      proposedBatch:item.proposedBatch,
      dependencies:item.proposedDependencies,
      dependencyGovernance:'PLANNING_PROPOSAL_NOT_APPROVED',
      evidenceFields:item.mandatoryEvidenceFields,
      restrictions:item.executionRestrictions,
      status:'NOT_RUN',
      runId:null,
      tester:null,
      reviewer:null,
      executedAtUtc:null,
      actualResult:null,
      servedApiSha:null,
      servedFrontendSha:null,
      evidence:[],
      acceptedClinicalUatPass:false,
    };
  });
  assert.equal(rows.length,52);
  assert.equal(rows.filter(x=>x.sourceCollection==='environmentChecks').length,4);
  assert.equal(rows.filter(x=>x.scopeReview==='CROSS_ENVIRONMENT_PROOF_REQUIRES_REVIEW').length,2);
  assert.ok(rows.every(x=>x.status==='NOT_RUN'&&x.acceptedClinicalUatPass===false));
  return {
    schema:'carepoint-v4-f3-uat52-execution-worksheet-v1',
    status:'PREPARED_NOT_EXECUTED',
    generatedAtUtc:observedAtUtc,
    canonicalApproval:APPROVAL,
    definitionSha256:DEF,
    selectedF3ApiSha:F3,
    originalPlanningApiSha:plan.candidateApiSha,
    sourceSha256,
    counts:{
      total:52,application:48,environment:4,retainedBacklogExcluded:38,
      crossEnvironmentReviewCases:2,notRun:52,acceptedUatPass:0,
    },
    gates:{
      planningDependenciesOnly:true,
      independentReviewerAssigned:false,
      authenticatedUatExecuted:false,
      privateF3FrontendShaAccepted:false,
      privateF3PublicHttpsAvailable:false,
      manualCrossEnvironmentDecisionRequired:true,
      clinicalUatAccepted:false,
      primaryReady:false,
      productionReleaseApproved:false,
    },
    cases:rows,
  };
}

function csvCell(value){
  let content=Array.isArray(value)?value.join(' | '):(value==null?'':String(value));
  // Prevent spreadsheet formula injection, even in values imported from sources.
  if(/^[=+\-@\t\r]/.test(content))content="'"+content;
  return '"'+content.replace(/"/g,'""')+'"';
}

export function worksheetCsv(worksheet){
  const headers=['id','area','priority','page','expected','testTarget','scopeReview','scopeCaveat',
    'proposedBatch','dependencies','dependencyGovernance','status','runId','tester',
    'reviewer','executedAtUtc','servedApiSha','servedFrontendSha','evidenceCount'];
  const values=worksheet.cases.map(c=>headers.map(k=>k==='evidenceCount'?c.evidence.length:c[k]));
  return [headers,...values].map(row=>row.map(csvCell).join(',')).join('\n')+'\n';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [approvedPath,targetPath,planPath,jsonPath,csvPath]=process.argv.slice(2);
  if(![approvedPath,targetPath,planPath,jsonPath,csvPath].every(Boolean)){
    console.error('Usage: node v4-f3-uat52-execution-worksheet.mjs APPROVED.json D002_TARGET.json PLAN.json OUTPUT.json OUTPUT.csv');
    process.exitCode=2;
  }else{
    try{
      const source={approved:readFileSync(approvedPath),target:readFileSync(targetPath),plan:readFileSync(planPath)};
      const worksheet=buildWorksheet({
        approved:JSON.parse(source.approved),target:JSON.parse(source.target),plan:JSON.parse(source.plan),
        sourceSha256:Object.fromEntries(Object.entries(source).map(([k,v])=>[k,sha256(v)])),
        observedAtUtc:new Date().toISOString(),
      });
      writeFileSync(jsonPath,JSON.stringify(worksheet,null,2)+'\n',{flag:'wx'});
      writeFileSync(csvPath,worksheetCsv(worksheet),{flag:'wx'});
      console.log(JSON.stringify({status:worksheet.status,cases:52,
        crossEnvironmentReview:worksheet.counts.crossEnvironmentReviewCases,
        clinicalPass:0,definitionSha:worksheet.definitionSha256}));
    }catch(e){console.error('F3_UAT52_WORKSHEET_BLOCKED:',e.message);process.exitCode=1;}
  }
}
