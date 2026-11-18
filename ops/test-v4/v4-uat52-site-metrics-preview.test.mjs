import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const site = process.env.CPV4_SITE_PREVIEW_DIR ?? '/srv/cpv4-closeout/releases/20261118-canonical52-preview-v20';
const logic = createRequire(import.meta.url)(join(site, 'assets/logic.js'));
const seedText = readFileSync(join(site, 'assets/seed.js'), 'utf8');
const seed = JSON.parse(seedText.slice('window.CAREPOINT_SEED='.length).trim().replace(/;$/, ''));
const manifest = JSON.parse(readFileSync(join(here, 'v4-uat52-canonical-proposal-20261118.json'), 'utf8'));

function acceptedFixture() {
  const state = structuredClone(seed);
  const canonical = logic.parseCanonical(manifest, state);
  state.canonical52 = { ...canonical, approved: true, approvedBy: 'synthetic-reviewer', approvalReference: 'SYNTHETIC_NOT_REAL' };
  state.release.servedSha = 'a'.repeat(40);
  state.evidence = [];
  for (const [n, row] of manifest.cases.entries()) {
    const target = state.uatCases.find(c => c.id === row.id) ?? state.environmentChecks.find(c => c.id === row.id);
    assert.ok(target, 'Missing mapped source case ' + row.id);
    const evidenceId = 'synthetic-case-' + n;
    Object.assign(target, {
      status:'PASS', sha:'a'.repeat(40), runId:'fixture-run-'+n,
      tester:'synthetic-tester', reviewer:'synthetic-reviewer', environment:'synthetic-uat',
      testedAt:'2026-11-18T00:00:00Z', evidenceIds:[evidenceId],
    });
    state.evidence.push({
      id:evidenceId, sha256:'b'.repeat(64), size:29,
      fileName:'synthetic.txt', createdAt:'2026-11-18T00:00:00Z',
    });
  }
  return state;
}

test('52/52 import includes four prerequisite environment IDs', () => {
  const parsed = logic.parseCanonical(manifest, seed);
  assert.equal(parsed.approved, false);
  assert.equal(parsed.cases.length, 52);
  assert.equal(parsed.cases.filter(c => c.route === 'environmentChecks').length, 4);
  assert.equal(logic.metrics({...seed,canonical52:parsed}).canonicalPassed, null);
});

test('52 accepted synthetic records count as 52, even with four environment cases', () => {
  const state = acceptedFixture();
  const metrics = logic.metrics(state);
  assert.equal(metrics.canonicalPassed, 52);
  assert.equal(metrics.uat.PASS, 48); // UAT cases exclude four environment prerequisites.
});

test('one environment case without evidence fails canonical acceptance', () => {
  const state=acceptedFixture();
  const id=manifest.cases.find(c=>c.route==='environmentChecks').id;
  state.environmentChecks.find(c=>c.id===id).evidenceIds=[];
  assert.equal(logic.metrics(state).canonicalPassed,51);
});

test('one environment case with a different served SHA fails', () => {
  const state=acceptedFixture();
  const id=manifest.cases.find(c=>c.route==='environmentChecks').id;
  state.environmentChecks.find(c=>c.id===id).sha='f'.repeat(40);
  assert.equal(logic.metrics(state).canonicalPassed,51);
});

test('unknown Site UAT case is never silently mapped', () => {
  const damaged=structuredClone(manifest);
  damaged.cases[0].mappedCaseIds=['UNKNOWN-UAT'];
  assert.throws(()=>logic.parseCanonical(damaged,seed),/Invalid mapping/);
});

test('draft definition is anchored to its content hash', () => {
  const digest=createHash('sha256').update(JSON.stringify(manifest.cases)).digest('hex');
  assert.equal(digest,manifest.definitionSha);
});

test('approved definitions alone do not credit any current UAT acceptance', () => {
  const approved = JSON.parse(readFileSync(join(here, 'v4-uat52-canonical-approved-20261118.json'), 'utf8'));
  const state = structuredClone(seed);
  state.canonical52 = approved;
  const metrics = logic.metrics(state);
  assert.equal(metrics.canonicalApproved, true);
  assert.equal(metrics.canonicalPassed, 0);
  assert.equal(metrics.uat.PASS, 0);
  assert.ok(logic.releaseEligibility(state).reasons.includes('LIVE_52_NOT_ACCEPTED'));
  assert.equal(logic.releaseEligibility(state).primaryReady, false);
});

test('synthetic 52/52 never creates release approval or clinical results in persisted seed', () => {
  const simulated=acceptedFixture();
  assert.equal(logic.releaseEligibility(simulated).primaryReady,false);
  assert.equal(seed.release.servedSha,'');
  assert.equal(logic.metrics(seed).uat.PASS,0);
});
