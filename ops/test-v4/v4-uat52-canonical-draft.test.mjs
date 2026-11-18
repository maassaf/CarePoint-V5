import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCanonicalDraft, parseSiteSeed } from './v4-uat52-canonical-draft.mjs';

function fixture() {
  const selected = Array.from({ length: 52 }, (_, n) => {
    const id = n < 4 ? 'UAT-' + String(n + 1).padStart(4, '0') : 'ADM-UAT-' + String(n + 1).padStart(3, '0');
    return {
      id, sourceDomain: n < 4 ? 'environment' : 'admin', siteAreaId: n < 4 ? 'devops' : 'admin',
      sourceLabel: 'Case ' + n, siteLabel: 'Case ' + n, sourceExpected: 'Expected ' + n,
      selection: 'SELECTED_CANDIDATE', candidateStatus: 'NOT_RUN', ledgerStatus: 'NOT_RUN',
    };
  });
  const retained = Array.from({ length: 38 }, (_, n) => ({
    id: 'PAT-UAT-' + String(n + 1).padStart(3, '0'),
    sourceDomain: 'patient', siteAreaId: 'patient',
    sourceLabel: 'Backlog ' + n, siteLabel: 'Backlog ' + n,
    sourceExpected: 'Expected backlog ' + n,
    selection: 'RETAINED_BACKLOG', candidateStatus: 'DEFERRED', ledgerStatus: 'NOT_SELECTED',
  }));
  selected[1].id = 'UAT-0002';selected[1].sourceLabel = 'V4 release identity';selected[1].siteLabel = 'Release identity';
  selected[2].sourceLabel = 'V4 public HTTPS';selected[2].siteLabel = 'Public HTTPS';
  selected[4].id = 'TRN-UAT-016';selected[4].sourceDomain = 'transport';
  selected[4].sourceLabel = 'Lifecycle skip attempt'; selected[4].siteLabel = 'Lifecycle skip rejection';
  selected[4].sourceExpected = 'server rejects illegal state skip';
  const backlogIds=['UAT-0006','TRN-UAT-012','TRN-UAT-013','TRN-UAT-014','TRN-UAT-015'];
  for (let n=0;n<5;n++) {
    retained[n].id = backlogIds[n];
    retained[n].sourceLabel = n===0 ? 'Admin login' : 'Lifecycle ' + n;
    retained[n].siteLabel = n===0 ? 'Admin login/MFA' : 'Site ' + n;
  }
  // Keep 84 app + 6 environment records in the complete 90-item Site inventory.
  const all = selected.concat(retained);
  // Explicitly classify only the four selected UAT records as environment.
  // The two retained environment records must have IDs distinct from clinical records.
  const envIds = new Set(selected.slice(0, 4).map(x => x.id));
  envIds.add(retained[0].id);
  retained[1].id = 'UAT-0007';
  retained[1].sourceDomain = 'environment';
  envIds.add(retained[1].id);
  const seed = {
    environmentChecks: all.filter(x => envIds.has(x.id)).map(x => ({ id:x.id, label:x.siteLabel })),
    uatCases: all.filter(x => !envIds.has(x.id)).map(x => ({ id:x.id, label:x.siteLabel })),
  };
  return {
    crosswalk: { schema:'carepoint-v4-d001-crosswalk-proposal-v1', approval:'NOT_APPROVED',
      candidateSha:'a'.repeat(40), rows:all },
    execution: { schema:'cpv4-option-b-uat52-execution-plan-v1',
      decision:'OPTION_B_52_ONLY_FOR_UAT_CLOSURE', approvedCanonicalDefinitions:false,
      executedPassCount:0, primaryReady:false, candidateApiSha:'a'.repeat(40),
      selectedCases:selected.map(row=>({caseId:row.id})) },
    seed,
  };
}
test('canonical draft preserves 52 selected, 38 retained and four environmental cases',()=>{
  const {manifest,review}=buildCanonicalDraft(fixture());
  assert.equal(manifest.approved,false);
  assert.equal(manifest.cases.length,52);
  assert.equal(review.counts.retainedBacklog,38);
  assert.equal(review.counts.selectedEnvironment,4);
  assert.equal(review.counts.selectedLabelDifferences,3);
  assert.equal(review.counts.retainedLabelDifferences,5);
  assert.equal(review.gates.primaryReady,false);
  assert.ok(manifest.cases.find(x=>x.id==='UAT-0002').route==='environmentChecks');
  assert.ok(manifest.cases.find(x=>x.id==='TRN-UAT-016').label.includes('rejection required'));
});
test('manifest definition hash is repeatable',()=>{
  const a=buildCanonicalDraft(fixture());const b=buildCanonicalDraft(fixture());
  assert.equal(a.manifest.definitionSha,b.manifest.definitionSha);
});
test('changed selection is rejected',()=>{
  const data=fixture();data.execution.selectedCases[0].caseId='UNKNOWN';
  assert.throws(()=>buildCanonicalDraft(data),/selection mismatch/);
});
test('source/site test label disagreement is rejected',()=>{
  const data=fixture();data.seed.uatCases[0].label='Altered';
  assert.throws(()=>buildCanonicalDraft(data),/Site label differs/);
});
test('missing expected behavior is rejected',()=>{
  const data=fixture();data.crosswalk.rows[0].sourceExpected='';
  assert.throws(()=>buildCanonicalDraft(data),/Expected behavior missing/);
});
test('no implicit release approval',()=>{
  const data=fixture();data.crosswalk.approval='APPROVED';
  assert.throws(()=>buildCanonicalDraft(data));
});
test('prior PASS cannot be imported as new evidence',()=>{
  const data=fixture();data.crosswalk.rows[0].candidateStatus='PASS';
  assert.throws(()=>buildCanonicalDraft(data),/NOT_RUN/);
});
test('Site seed requires both inventories',()=>{
  assert.throws(()=>parseSiteSeed('window.CAREPOINT_SEED={"uatCases":[]};'),/Missing/);
  assert.deepEqual(parseSiteSeed('window.CAREPOINT_SEED={"uatCases":[],"environmentChecks":[]};'),{uatCases:[],environmentChecks:[]});
});
