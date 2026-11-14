import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const sha40=/^[0-9a-f]{40}$/;
const exactCandidateSha="36e92aff1e63195c8146eeabd7abab5c784ee774";
const nonempty=(value)=>typeof value==="string" && value.trim().length>0;
const timestamp=(value)=>nonempty(value) && Number.isFinite(Date.parse(value)) && /T.*(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value);
const sourceRoot=new URL("../../",import.meta.url);
const json=(name)=>JSON.parse(readFileSync(new URL(name,sourceRoot),"utf8"));

function requireEvidence(c,which,candidateSha,{frontend=false,negative=false}={}){
  assert.equal(c.servedApiSha,candidateSha,which+" served API SHA must match exact candidate");
  if(frontend)assert.equal(c.servedFrontendSha,candidateSha,which+" served frontend SHA must match");
  assert.ok(timestamp(c.executedAt),which+" must have timestamped execution");
  assert.ok(nonempty(c.tester),which+" must identify executor");
  assert.ok(nonempty(c.reviewedBy),which+" needs an independent reviewer");
  assert.notEqual(c.tester,c.reviewedBy,which+" reviewer cannot equal executor");
  assert.ok(nonempty(c.actualResult),which+" requires the observed result");
  assert.ok(Array.isArray(c.evidence)&&c.evidence.length>0,which+" needs attached evidence");
  for(const item of c.evidence){
    assert.ok(item&&typeof item==="object"&&!Array.isArray(item),which+" evidence must be structured");
    assert.ok(nonempty(item.ref),which+" evidence requires immutable reference");
    assert.match(item.sha256||"",/^[0-9a-f]{64}$/,which+" evidence requires sha256");
    assert.ok(timestamp(item.capturedAt),which+" evidence requires capture time");
  }
  if(negative){
    assert.ok(nonempty(c.fixtureId),which+" requires disposable fixture identity");
    assert.ok(nonempty(c.role),which+" requires authenticated role");
    assert.ok(nonempty(c.environment),which+" requires environment attestation");
    assert.ok(nonempty(c.expectedResult),which+" requires expected denial/invariant");
    assert.ok(nonempty(c.requestId),which+" requires redacted HTTP request correlation");
  }
}

function ensureNotRun(c,which){
  assert.deepEqual(c.evidence,[],which+" unexecuted must not contain evidence");
  assert.equal(c.executedAt,null,which+" unexecuted cannot have execution timestamp");
  assert.equal(c.reviewedBy,null,which+" unexecuted cannot be signed off");
  if(Object.hasOwn(c,"servedApiSha"))assert.equal(c.servedApiSha,null,which+" unexecuted cannot claim SHA attestation");
  if(Object.hasOwn(c,"servedFrontendSha"))assert.equal(c.servedFrontendSha,null,which+" unexecuted cannot claim frontend attestation");
  if(Object.hasOwn(c,"tester"))assert.equal(c.tester,null,which+" unexecuted cannot name tester");
  if(Object.hasOwn(c,"actualResult"))assert.equal(c.actualResult,null,which+" unexecuted cannot claim an observed result");
}

export function validateEvidenceLedger({ledger,selection,negativeInventory}){
  assert.ok(ledger&&selection&&negativeInventory,"all three source documents must exist");
  assert.equal(ledger.schemaVersion,1);
  assert.equal(ledger.kind,"exact-candidate-UAT-evidence-ledger");
  assert.match(ledger.candidateSha||"",sha40,"exact 40-character candidate SHA required");
  assert.equal(ledger.candidateSha,exactCandidateSha,"candidate-specific evidence ledger cannot be reassigned to another commit");
  assert.equal(ledger.selectionBaselineSha,selection.targetCandidateSha,"selection source must remain immutable");
  assert.equal(ledger.selectedTotal,52);
  assert.equal(ledger.selectedTotal,selection.selectedCount);
  assert.equal(ledger.negativeTotal,38);
  assert.equal(ledger.negativeTotal,negativeInventory.cases.length);
  assert.ok(Array.isArray(ledger.selectedCases)&&ledger.selectedCases.length===52);
  assert.ok(Array.isArray(ledger.negativeCases)&&ledger.negativeCases.length===38);
  assert.equal(ledger.guardrails?.sourceTestPassDoesNotGrantUatPass,true);
  assert.equal(ledger.guardrails?.noProductionOrActiveStagingModification,true);
  assert.equal(typeof ledger.guardrails?.exactServedRevisionNotYetAttested,"boolean");
  assert.ok(["NOT_RUN","IN_PROGRESS","BLOCKED","COMPLETE"].includes(ledger.executionStatus),"execution phase must be explicit");
  const perDomain={};let selectedPass=0,negativePass=0,blockedPolicy=0;
  for(let i=0;i<selection.selectedCases.length;i++){
    const baseline=selection.selectedCases[i],c=ledger.selectedCases[i],which=baseline.id;
    assert.equal(c.id,which,"selected UAT ID cannot be reordered, duplicated or removed");
    for(const field of ["domain","priority","page"])assert.equal(c[field],baseline[field],which+" baseline field changed: "+field);
    perDomain[c.domain]=(perDomain[c.domain]||0)+1;
    assert.ok(["NOT_RUN","PASS","FAIL","BLOCKED_ENV"].includes(c.status),which+" unsupported status");
    if(c.status==="NOT_RUN")ensureNotRun(c,which);
    else if(c.status==="PASS"){
      selectedPass++;
      requireEvidence(c,which,ledger.candidateSha,{frontend:c.domain!=="environment"});
    }else{
      assert.ok(nonempty(c.actualResult),which+" failed/blocked outcome needs diagnosis");
      assert.ok(Array.isArray(c.evidence)&&c.evidence.length>0,which+" failed/blocked outcome needs evidence");
    }
  }
  assert.deepEqual(perDomain,ledger.countsByDomain,"domain counts must match exact selected cases");
  const ids=new Set();
  for(let i=0;i<negativeInventory.cases.length;i++){
    const baseline=negativeInventory.cases[i],c=ledger.negativeCases[i],which=baseline.id;
    assert.equal(c.id,which,"negative case ID/order mismatch");
    assert.equal(c.requiresPolicy,baseline.requiresPolicy,which+" policy flag cannot be weakened");
    assert.ok(!ids.has(which),"negative case ID duplicated");
    ids.add(which);
    assert.ok(["NOT_RUN","BLOCKED_POLICY","BLOCKED_ENV","PASS","FAIL"].includes(c.status),which+" invalid status");
    if(c.status==="NOT_RUN")ensureNotRun(c,which);
    if(c.status==="BLOCKED_POLICY"){
      assert.equal(c.requiresPolicy,true,which+" only policy-dependent cases may be policy blocked");
      ensureNotRun(c,which);
      blockedPolicy++;
    }else if(c.requiresPolicy){
      assert.ok(nonempty(c.policyDecisionRef),which+" cannot run without approved policy reference");
      assert.ok(nonempty(c.policyApprovedBy),which+" requires named policy approver");
    }
    if(c.status==="PASS"){
      negativePass++;
      requireEvidence(c,which,ledger.candidateSha,{negative:true});
    }else if(c.status==="FAIL"||c.status==="BLOCKED_ENV"){
      assert.ok(nonempty(c.actualResult),which+" failure/blocker must have diagnosis");
      assert.ok(Array.isArray(c.evidence)&&c.evidence.length>0,which+" failure/blocker must preserve evidence");
    }
  }
  assert.equal(ledger.verifiedNewPass,selectedPass,"aggregate selected UAT PASS cannot be fabricated");
  assert.equal(ledger.negativePolicyBlocked,blockedPolicy,"policy-blocked count must match per-case states");
  const recordedPasses=selectedPass+negativePass;
  if(ledger.executionStatus==="NOT_RUN")assert.equal(recordedPasses,0,"NOT_RUN phase cannot contain PASS");
  if(ledger.executionStatus==="COMPLETE"){
    assert.equal(selectedPass,52,"complete phase requires all 52 selected cases");
    assert.equal(negativePass,38,"complete phase requires all 38 negatives");
  }
  if(recordedPasses>0)assert.equal(ledger.guardrails.exactServedRevisionNotYetAttested,false,"no PASS until actual served-source attestation");
  if(!ledger.guardrails.exactServedRevisionNotYetAttested){
    const attestation=ledger.exactServedRevisionAttestation;
    assert.equal(attestation?.apiSha,ledger.candidateSha,"attested API SHA must match candidate");
    assert.ok(timestamp(attestation?.verifiedAt),"served-source attestation needs timestamp");
    assert.ok(nonempty(attestation?.verifier),"served-source attestation needs verifier");
    assert.ok(nonempty(attestation?.evidence?.ref),"served-source attestation needs evidence reference");
    assert.match(attestation?.evidence?.sha256||"",/^[0-9a-f]{64}$/, "served-source attestation must be content-addressed");
  }
  if(!ledger.authenticatedUatExecuted)assert.equal(recordedPasses,0,"no PASS without authenticated UAT attestation");
  if(!ledger.clinicalUatExecuted){
    assert.equal(ledger.selectedCases.filter(c=>c.status==="PASS"&&c.domain!=="environment").length,0,
      "clinical domain PASS requires clinical UAT attestation");
  }
  if(ledger.releaseAccepted){
    assert.equal(selectedPass,52,"release approval requires all selected UAT PASS");
    assert.equal(negativePass,38,"release approval requires every negative PASS");
    assert.ok(nonempty(ledger.releaseApproval?.reference),"release approval requires signed reference");
    assert.ok(nonempty(ledger.releaseApproval?.approvedBy),"release approval requires named authority");
    assert.ok(timestamp(ledger.releaseApproval?.approvedAt),"release approval requires timestamp");
  }
  if(ledger.primaryReady){
    assert.equal(selectedPass,52,"all selected UAT must pass before PRIMARY_READY");
    assert.equal(negativePass,38,"all negative UAT must pass before PRIMARY_READY");
    assert.equal(ledger.releaseAccepted,true,"release approval is required");
    assert.ok(nonempty(ledger.releaseApproval?.reference),"signed release evidence required");
    assert.ok(nonempty(ledger.releaseApproval?.approvedBy),"named release authority required");
    assert.ok(timestamp(ledger.releaseApproval?.approvedAt),"timestamped release approval required");
  }
  assert.equal(typeof ledger.primaryReady,"boolean");
  return {
    status:"V4_UAT_EVIDENCE_GUARD_PASS",
    sourceCandidateSha:ledger.candidateSha,
    selectedTotal:52,selectedPass,
    negativeTotal:38,negativePass,policyBlocked:blockedPolicy,
    noCasesPromotedWithoutEvidence:true,
    authenticatedClinicalUatEstablished:selectedPass>0,
    primaryReady:ledger.primaryReady,
  };
}

export function validateDefaultLedger(){
  return validateEvidenceLedger({
    ledger:json("docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json"),
    selection:json("docs/testing/v4-risk-selected-52-revalidation.json"),
    negativeInventory:json("docs/testing/v4-negative-regression-inventory.json"),
  });
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{console.log(JSON.stringify(validateDefaultLedger()));}
  catch(error){console.error("V4_UAT_EVIDENCE_GUARD_BLOCKED "+String(error.message));process.exitCode=1;}
}
