import assert from 'node:assert/strict';
import test from 'node:test';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {inspectUatProvenance} from '../ops/test-v4/v4-uat-provenance-readonly.mjs';
const good='57b5b667109e2972e59be18657b5996edf639ea4';
const legacy=readFileSync(new URL('../ops/test-v4/UAT_PAGE_BY_PAGE.md',import.meta.url),'utf8');
const matrix=readFileSync(new URL('../docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../docs/testing/v4-negative-regression-inventory.json',import.meta.url),'utf8'));
const input=()=>({candidateSha:good,legacyText:legacy,matrixText:matrix,manifest:structuredClone(manifest)});

test('preserves all 90 historical PASS without granting candidate PASS',()=>{
 const r=inspectUatProvenance(input());
 assert.equal(r.historicalSha,'901d9355d40ab7467a6467c0fae515a1f6db473a');
 assert.equal(r.historicalPageLevel.total,90);
 assert.equal(r.historicalPageLevel.historicalPassRecorded,90);
 assert.equal(r.historicalPageLevel.newlyRevalidated,0);
 assert.equal(r.historicalPageLevel.cases.every(x=>x.candidateRevalidation==='NOT_RUN'),true);
 assert.equal(r.primaryReady,false);assert.equal(r.releaseAcceptance,false);
});

test('keeps separate 38 negative and 52-case programs without fabricated PASS',()=>{
 const r=inspectUatProvenance(input());
 assert.deepEqual({total:r.separateNegativeCases.total,policy:r.separateNegativeCases.policyBlocked,
  independent:r.separateNegativeCases.policyIndependentNotRun},
  {total:38,policy:15,independent:23});
 assert.equal(r.separateNegativeCases.cases.every(x=>x.status==='NOT_RUN'||x.status==='BLOCKED_POLICY'),true);
 assert.equal(r.separate52CaseProgram.exactCaseIdsAvailableFromTheseSources,false);
 assert.equal(r.separate52CaseProgram.candidateRevalidation,'NOT_ESTABLISHED');
});

test('demands explicit new full-length commit identity',()=>{
 for(const candidateSha of [undefined,null,'',good.slice(0,12),'not-sha','G'.repeat(40),
  '901d9355d40ab7467a6467c0fae515a1f6db473a']){
  assert.throws(()=>inspectUatProvenance({...input(),candidateSha}));
 }
});

test('denies accidental historical PASS alteration or duplicate ID',()=>{
 const v=input();v.legacyText=v.legacyText.replace('| ADM-UAT-001 |','| ADM-UAT-002 |');
 assert.throws(()=>inspectUatProvenance(v),/Duplicate/);
 const v2=input();v2.legacyText=v2.legacyText.replace('| ADM-UAT-001 | Login | valid\/invalid credentials, session creation, logout | PASS |',
 '| ADM-UAT-001 | Login | valid/invalid credentials, session creation, logout | FAIL |');
 assert.throws(()=>inspectUatProvenance(v2),/historical baseline/);
});

test('denies fabricated negative PASS and policy reclassification',()=>{
 const v=input();v.matrixText=v.matrixText.replace('| TR-NEG-01 |', '| TR-NEG-01 |').replace(/(\| TR-NEG-01 \|[^\n]*)BLOCKED_POLICY/, '$1PASS');
 assert.throws(()=>inspectUatProvenance(v),/mismatch/);
 const v2=input();v2.manifest.cases.find(x=>x.id==='TR-NEG-01').requiresPolicy=false;
 assert.throws(()=>inspectUatProvenance(v2),/mismatch/);
});

test('denies missing/duplicate inventory IDs or changed schema',()=>{
 const v=input();v.manifest.cases[1]={...v.manifest.cases[0]};
 assert.throws(()=>inspectUatProvenance(v));
 const v2=input();v2.manifest.schemaVersion=99;
 assert.throws(()=>inspectUatProvenance(v2),/schema/);
});

test('readonly CLI without candidate identity fails before producing results',()=>{
 const file=fileURLToPath(new URL('../ops/test-v4/v4-uat-provenance-readonly.mjs',import.meta.url));
 const r=spawnSync(process.execPath,[file],{encoding:'utf8',timeout:10000});
 assert.equal(r.status,1);assert.match(r.stderr,/explicit 40-character/);
});
