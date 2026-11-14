import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateEvidenceLedger, validateDefaultLedger } from "../ops/test-v4/v4-uat-evidence-ledger-guard.mjs";

const json=(file)=>JSON.parse(readFileSync(new URL("../docs/testing/"+file,import.meta.url),"utf8"));
const baseline={
  ledger:json("v4-uat52-36e92aff-evidence-ledger-2026-11-14.json"),
  selection:json("v4-risk-selected-52-revalidation.json"),
  negativeInventory:json("v4-negative-regression-inventory.json"),
};
const clone=()=>structuredClone(baseline);
const sampleEvidence=()=>[{
  ref:"immutable://simulated-test-only/fixture-1",
  sha256:"a".repeat(64),
  capturedAt:"2026-11-14T12:00:00Z",
}];
function attest(payload){
  payload.ledger.guardrails.exactServedRevisionNotYetAttested=false;
  payload.ledger.exactServedRevisionAttestation={
    apiSha:payload.ledger.candidateSha,
    verifiedAt:"2026-11-14T12:00:00Z",
    verifier:"test-only-attestor",
    evidence:sampleEvidence()[0],
  };
}
function markSelected(payload,index=0){
  const c=payload.ledger.selectedCases[index];
  c.status="PASS";
  c.executedAt="2026-11-14T12:01:00Z";
  c.tester="synthetic-executor";
  c.reviewedBy="independent-synthetic-reviewer";
  c.servedApiSha=payload.ledger.candidateSha;
  c.servedFrontendSha=c.domain==="environment"?null:payload.ledger.candidateSha;
  c.actualResult="Synthetic test-only observed 200";
  c.evidence=sampleEvidence();
  payload.ledger.verifiedNewPass=1;
  payload.ledger.executionStatus="IN_PROGRESS";
  payload.ledger.authenticatedUatExecuted=true;
  payload.ledger.clinicalUatExecuted=c.domain!=="environment";
  attest(payload);
  return c;
}
function markNegative(payload,index=payload.ledger.negativeCases.findIndex(c=>!c.requiresPolicy)){
  const c=payload.ledger.negativeCases[index];
  c.status="PASS";
  c.executedAt="2026-11-14T12:01:00Z";
  c.tester="synthetic-executor";
  c.reviewedBy="independent-synthetic-reviewer";
  c.servedApiSha=payload.ledger.candidateSha;
  c.actualResult="Synthetic test-only observed access denial";
  c.expectedResult="HTTP 403 denied";
  c.role="PATIENT";
  c.environment="private synthetic-only laboratory";
  c.fixtureId="synthetic-patient-001";
  c.requestId="synthetic-request-redacted-001";
  c.evidence=sampleEvidence();
  if(c.requiresPolicy){
    c.policyDecisionRef="synthetic-policy-ref";
    c.policyApprovedBy="synthetic-policy-authorizer";
    payload.ledger.negativePolicyBlocked--;
  }
  payload.ledger.executionStatus="IN_PROGRESS";
  payload.ledger.authenticatedUatExecuted=true;
  attest(payload);
  return c;
}

test("current exact-SHA ledger keeps 52 UAT and 38 negatives unapproved",()=>{
  const outcome=validateDefaultLedger();
  assert.equal(outcome.selectedTotal,52);
  assert.equal(outcome.negativeTotal,38);
  assert.equal(outcome.selectedPass,0);
  assert.equal(outcome.negativePass,0);
  assert.equal(outcome.policyBlocked,15);
  assert.equal(outcome.primaryReady,false);
});
test("validated synthetic future UAT proof is structurally accepted but never written to ledger",()=>{
  const p=clone();markSelected(p);
  assert.equal(validateEvidenceLedger(p).selectedPass,1);
  assert.equal(validateDefaultLedger().selectedPass,0);
});
test("future environment-only verification does not falsely require a clinical session",()=>{
  const p=clone();markSelected(p,0);p.ledger.clinicalUatExecuted=false;
  assert.equal(validateEvidenceLedger(p).selectedPass,1);
});
test("authenticated future synthetic negative proof can pass with exact-source attestation",()=>{
  const p=clone();markNegative(p);
  assert.equal(validateEvidenceLedger(p).negativePass,1);
  assert.equal(validateDefaultLedger().negativePass,0);
});
test("missing selected case and duplicated IDs fail closed",()=>{
  const p=clone();p.ledger.selectedCases.pop();assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.selectedCases[1].id=q.ledger.selectedCases[0].id;
  assert.throws(()=>validateEvidenceLedger(q));
});
test("source-priority, domain and page tampering is rejected",()=>{
  for(const field of ["priority","domain","page"]){
    const p=clone();p.ledger.selectedCases[0][field]="TAMPERED";assert.throws(()=>validateEvidenceLedger(p));
  }
});
test("unexecuted case cannot contain fabricated screenshots or timestamps",()=>{
  const p=clone();p.ledger.selectedCases[0].evidence=sampleEvidence();assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.negativeCases[0].executedAt="2026-11-14T12:01:00Z";
  assert.throws(()=>validateEvidenceLedger(q));
});
test("forged selected PASS without evidence is blocked",()=>{
  const p=clone();p.ledger.selectedCases[0].status="PASS";p.ledger.verifiedNewPass=1;
  assert.throws(()=>validateEvidenceLedger(p));
});
test("selected PASS cannot reference wrong API or frontend revision",()=>{
  const p=clone();markSelected(p);p.ledger.selectedCases[0].servedApiSha="b".repeat(40);
  assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();const i=q.ledger.selectedCases.findIndex(c=>c.domain!=="environment");
  markSelected(q,i);q.ledger.selectedCases[i].servedFrontendSha="b".repeat(40);
  assert.throws(()=>validateEvidenceLedger(q));
});
test("PASS requires exact deployment attestation and cannot use source-only CI",()=>{
  const p=clone();markSelected(p);p.ledger.guardrails.exactServedRevisionNotYetAttested=true;
  assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();markNegative(q);q.ledger.exactServedRevisionAttestation.apiSha="c".repeat(40);
  assert.throws(()=>validateEvidenceLedger(q));
});
test("PASS requires independent review, content hash and capture timestamps",()=>{
  const p=clone();const c=markSelected(p);c.reviewedBy=c.tester;
  assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();const n=markNegative(q);n.evidence[0].sha256="no-hash";
  assert.throws(()=>validateEvidenceLedger(q));
  const t=clone();const v=markSelected(t);v.evidence[0].capturedAt="not-a-timestamp";
  assert.throws(()=>validateEvidenceLedger(t));
});
test("unattested authenticated UAT flag cannot claim clinical or negative PASS",()=>{
  const p=clone();markNegative(p);p.ledger.authenticatedUatExecuted=false;
  assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();const i=q.ledger.selectedCases.findIndex(c=>c.domain==="patient");markSelected(q,i);
  q.ledger.clinicalUatExecuted=false;assert.throws(()=>validateEvidenceLedger(q));
});
test("negative policy flags and their immutable original case order cannot be changed",()=>{
  const p=clone();p.ledger.negativeCases[0].requiresPolicy=false;assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.negativeCases.reverse();assert.throws(()=>validateEvidenceLedger(q));
});
test("policy-independent case cannot be hidden behind BLOCKED_POLICY",()=>{
  const p=clone();const c=p.ledger.negativeCases.find(x=>!x.requiresPolicy);
  c.status="BLOCKED_POLICY";assert.throws(()=>validateEvidenceLedger(p));
});
test("policy-dependent case cannot be executed without approved policy reference",()=>{
  const p=clone();const i=p.ledger.negativeCases.findIndex(x=>x.requiresPolicy);
  const c=markNegative(p,i);delete c.policyDecisionRef;
  assert.throws(()=>validateEvidenceLedger(p));
});
test("negative PASS must identify its authenticated role, disposable fixture and HTTP request",()=>{
  const p=clone();const c=markNegative(p);delete c.role;assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();const d=markNegative(q);delete d.fixtureId;assert.throws(()=>validateEvidenceLedger(q));
  const t=clone();const e=markNegative(t);delete e.requestId;assert.throws(()=>validateEvidenceLedger(t));
});
test("stale aggregate PASS or policy-blocked counters are rejected",()=>{
  const p=clone();p.ledger.verifiedNewPass=52;assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.negativePolicyBlocked=0;assert.throws(()=>validateEvidenceLedger(q));
});
test("PRIMARY_READY and completed phase cannot be claimed from an empty ledger",()=>{
  const p=clone();p.ledger.primaryReady=true;assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.executionStatus="COMPLETE";assert.throws(()=>validateEvidenceLedger(q));
});
test("diagnostic results and evidence are mandatory for FAIL or environment BLOCKED",()=>{
  const p=clone();p.ledger.selectedCases[0].status="FAIL";assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.negativeCases[0].status="BLOCKED_ENV";assert.throws(()=>validateEvidenceLedger(q));
});
test("irreversible no-production-change and source/clinical separation guards cannot be cleared",()=>{
  const p=clone();p.ledger.guardrails.noProductionOrActiveStagingModification=false;assert.throws(()=>validateEvidenceLedger(p));
  const q=clone();q.ledger.guardrails.sourceTestPassDoesNotGrantUatPass=false;assert.throws(()=>validateEvidenceLedger(q));
});
test("case-specific UAT ledger cannot be silently reassigned to an older or unrelated SHA",()=>{
  const p=clone();p.ledger.candidateSha="e8f29e5effe125c8304f76b2cb67858e4c8e0cdd";
  assert.throws(()=>validateEvidenceLedger(p));
});
test("marking exact-source attested requires a timestamped content-addressed attestation",()=>{
  const p=clone();p.ledger.guardrails.exactServedRevisionNotYetAttested=false;
  assert.throws(()=>validateEvidenceLedger(p));
});
test("release acceptance alone cannot be marked before the entire UAT and negatives pass",()=>{
  const p=clone();p.ledger.releaseAccepted=true;
  assert.throws(()=>validateEvidenceLedger(p));
});
