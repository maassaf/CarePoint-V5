import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {buildWorksheet,worksheetCsv,F3,DEF} from './v4-f3-uat52-execution-worksheet.mjs';

const approvedPath=process.env.CPV4_APPROVED_MANIFEST;
if(!approvedPath)throw Error('CPV4_APPROVED_MANIFEST must point to the exact owner-approved D001 definition');
const root='/opt/carepoint-v4/worktrees/v4-d002-selected-f3-20261118/ops/test-v4/';
const planPath='/srv/cpv4-closeout/analysis/20261117/OPTION-B-UAT52-EXECUTION-PLAN.json';
const raw={
  approved:JSON.parse(readFileSync(approvedPath,'utf8')),
  target:JSON.parse(readFileSync(root+'D002_SELECTED_F3_TARGET_20261118.json','utf8')),
  plan:JSON.parse(readFileSync(planPath,'utf8')),
  observedAtUtc:'2026-11-18T03:30:00.000Z',
};
const fixture=()=>structuredClone(raw);

test('all 52 canonical IDs remain present without artificial PASS',()=>{
  const w=buildWorksheet(fixture());
  assert.equal(w.status,'PREPARED_NOT_EXECUTED');
  assert.equal(w.counts.total,52);
  assert.equal(w.counts.application,48);
  assert.equal(w.counts.environment,4);
  assert.equal(w.counts.notRun,52);
  assert.equal(w.counts.acceptedUatPass,0);
  assert.equal(w.definitionSha256,DEF);
  assert.equal(w.selectedF3ApiSha,F3);
  assert.ok(w.cases.every(x=>x.status==='NOT_RUN'&&!x.acceptedClinicalUatPass));
  assert.ok(w.cases.every(x=>x.tester===null&&x.reviewer===null&&x.evidence.length===0));
  assert.equal(new Set(w.cases.map(x=>x.id)).size,52);
});
test('cross-environment prerequisites are never misattributed to selected F3',()=>{
  const w=buildWorksheet(fixture());
  const flagged=w.cases.filter(x=>x.scopeReview==='CROSS_ENVIRONMENT_PROOF_REQUIRES_REVIEW');
  assert.deepEqual(new Set(flagged.map(x=>x.id)),new Set(['UAT-0001','UAT-0003']));
  assert.match(flagged.find(x=>x.id==='UAT-0001').testTarget,/PUBLIC_API_4400/);
  assert.match(flagged.find(x=>x.id==='UAT-0003').testTarget,/PUBLIC_SIX_V4_HTTPS/);
  assert.equal(w.gates.manualCrossEnvironmentDecisionRequired,true);
  assert.equal(w.gates.privateF3PublicHttpsAvailable,false);
});
test('planning baseline SHA and selected private runtime remain distinguishable',()=>{
  const w=buildWorksheet(fixture());
  assert.notEqual(w.originalPlanningApiSha,w.selectedF3ApiSha);
  assert.equal(w.gates.primaryReady,false);
  assert.equal(w.gates.productionReleaseApproved,false);
  assert.ok(w.cases.every(x=>x.privateApiTargetSha===F3));
});
test('tampered approved expected behavior is rejected',()=>{
  const data=fixture();data.approved.cases[0].expected+=' changed';
  assert.throws(()=>buildWorksheet(data));
});
test('a changed approved definition SHA is rejected',()=>{
  const data=fixture();data.approved.definitionSha='a'.repeat(64);
  assert.throws(()=>buildWorksheet(data));
});
test('wrong selected runtime SHA is rejected',()=>{
  const data=fixture();data.target.selectedPrivateTargetSha='f'.repeat(40);
  assert.throws(()=>buildWorksheet(data));
});
test('fabricated pre-existing case PASS is refused',()=>{
  const data=fixture();data.target.cases[0].acceptedUatPass=true;
  assert.throws(()=>buildWorksheet(data));
});
test('source ID mismatches are refused without writing results',()=>{
  const data=fixture();data.plan.selectedCases[1].caseId='UNKNOWN-UAT';
  assert.throws(()=>buildWorksheet(data));
});
test('approval of planning dependencies cannot be silently substituted',()=>{
  const data=fixture();data.plan.selectedCases[2].dependencyOrigin='APPROVED';
  assert.throws(()=>buildWorksheet(data));
});
test('CSV export has one header and 52 rows and escapes formulas',()=>{
  const w=buildWorksheet(fixture());
  const lines=worksheetCsv(w).trimEnd().split('\n');
  assert.equal(lines.length,53);
  assert.ok(lines[0].includes('scopeReview'));
  assert.ok(lines.every(line=>line.startsWith('"')));
  const injected=structuredClone(w);
  injected.cases[0].page='=SUM(1,1)';
  assert.ok(worksheetCsv(injected).includes('"\'=SUM(1,1)"'));
});
