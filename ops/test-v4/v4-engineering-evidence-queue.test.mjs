import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {buildEvidenceQueue,parseSiteSeed,TRUSTED_SOURCE_SHA256} from './v4-engineering-evidence-queue.mjs';

const c='/opt/carepoint-v4/worktrees/v4-canonical52-focused-20261118/ops/test-v4/';
const d='/opt/carepoint-v4/worktrees/v4-d002-selected-f3-20261118/ops/test-v4/';
const seed=parseSiteSeed(readFileSync('/srv/cpv4-closeout/current/assets/seed.js','utf8'));
const reports={
  regression:JSON.parse(readFileSync(c+'SITE_ENGINEERING_REGRESSION_20261118.json','utf8')),
  closeout:JSON.parse(readFileSync(c+'SITE_CLOSEOUT_V20_DEPLOYMENT_20261118.json','utf8')),
  f3:JSON.parse(readFileSync(d+'F3_PRIVATE_READONLY_PREFLIGHT_20261118.json','utf8')),
  worksheet:JSON.parse(readFileSync(d+'F3_UAT52_EXECUTION_WORKSHEET_20261118.json','utf8')),
};
const data={
  seed,
  reports,
  inputSha256:{...TRUSTED_SOURCE_SHA256},
  observedAtUtc:'2026-11-18T03:50:00.000Z',
};
const copy=()=>structuredClone(data);

test('four technical sources map to unique existing subtasks',()=>{
  const q=buildEvidenceQueue(copy());
  assert.equal(q.status,'DRAFT_QUEUE_NO_AUTOMATED_APPROVAL');
  assert.equal(q.counts.technicalSources,4);
  assert.equal(q.counts.reviewPending,4);
  assert.equal(new Set(q.items.map(i=>i.targetSubtaskId)).size,4);
  assert.equal(q.items.find(i=>i.source==='regression').targetSubtaskId,'backend:BAC-07.02');
  assert.equal(q.items.find(i=>i.source==='f3').targetSubtaskId,'backend:BAC-07.01');
});
test('all approved clinical UAT and progress gates remain blocked',()=>{
  const q=buildEvidenceQueue(copy());
  assert.equal(q.counts.alreadyAcceptedClinicalPass,0);
  assert.equal(q.counts.allowedAutomaticProgressChanges,0);
  assert.ok(q.items.every(i=>i.reviewState==='PENDING_INDEPENDENT_REVIEW'));
  assert.ok(q.items.every(i=>!i.updateProposal.setVerified&&!i.updateProposal.setComplete));
  assert.ok(q.items.every(i=>!i.updateProposal.changeUatStatus&&!i.updateProposal.setPrimaryReady));
  assert.ok(!q.constraints.autoUploadEnabled&&!q.constraints.autoReleaseEnabled);
});
test('engineering PASS cannot become independent review',()=>{
  const f=copy();f.reports.regression.limitations.independentReviewer='fake-reviewer';
  assert.throws(()=>buildEvidenceQueue(f));
});
test('fabricated clinical acceptance inside technical report is rejected',()=>{
  const f=copy();f.reports.regression.limitations.clinicalUatPassCredited=1;
  assert.throws(()=>buildEvidenceQueue(f));
});
test('wrong private F3 candidate cannot be confused with public V4',()=>{
  const f=copy();f.reports.f3.selectedPrivateSha='e8f29e5effe125c8304f76b2cb67858e4c8e0cdd';
  assert.throws(()=>buildEvidenceQueue(f));
});
test('unexecuted worksheet cannot be credited as a test',()=>{
  const f=copy();f.reports.worksheet.cases[0].status='PASS';
  assert.throws(()=>buildEvidenceQueue(f));
});
test('a claimed production clinical cutover is rejected',()=>{
  const f=copy();f.reports.closeout.gates.productionClinicalCutoverAuthorized=true;
  assert.throws(()=>buildEvidenceQueue(f));
});
test('stale or unknown Site subtask IDs are rejected',()=>{
  const f=copy();f.seed.subtasks=f.seed.subtasks.filter(x=>x.id!=='backend:BAC-07.01');
  assert.throws(()=>buildEvidenceQueue(f),/Unknown Site subtask/);
});
test('private preflight must have seven valid response content hashes',()=>{
  const f=copy();f.reports.f3.checks[2].responseSha256='bad';
  assert.throws(()=>buildEvidenceQueue(f));
});
test('an unreviewed source digest cannot be auto-ingested even when fields match',()=>{
  const f=copy();f.inputSha256.regression='a'.repeat(64);
  assert.throws(()=>buildEvidenceQueue(f),/Unreviewed input source digest/);
});
test('seed parser must have expected shape',()=>{
  assert.throws(()=>parseSiteSeed('bad'),{name:'AssertionError'});
  assert.throws(()=>parseSiteSeed('window.CAREPOINT_SEED={"uatCases":[]};'));
});
