import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSiteSeed, reconcileUatSelection } from './v4-uat52-site-crosswalk.mjs';

function fixture() {
  return {
    selection: {
      selectedCases: [
        { id: 'ADM-UAT-001', page: 'Admin login' },
        { id: 'UAT-0001', page: 'API health' },
      ],
      retainedBacklogCases: [{ id: 'PAT-UAT-001', page: 'Patient login' }],
    },
    ledger: {
      candidateSha: 'a'.repeat(40),
      selectedCases: [
        { id: 'ADM-UAT-001', status: 'NOT_RUN' },
        { id: 'UAT-0001', status: 'NOT_RUN' },
      ],
    },
    inventory: [
      { id: 'ADM-UAT-001', label: 'Admin login' },
      { id: 'PAT-UAT-001', label: 'Patient sign-in' },
    ],
    environment: [{ id: 'UAT-0001', label: 'API health' }],
    selectedTotal: 2,
  };
}

test('complete source/ledger/Site coverage never constitutes an approval', () => {
  const output = reconcileUatSelection(fixture());
  assert.equal(output.coverageComplete, true);
  assert.equal(output.selectedCount, 2);
  assert.equal(output.retainedCount, 1);
  assert.equal(output.currentAcceptedCases, 0);
  assert.equal(output.approval, 'REQUIRES_MANUAL_APPROVAL');
  assert.equal(output.clinicalUatExecuted, false);
  assert.deepEqual(output.labelDifferences.map(value => value.id), ['PAT-UAT-001']);
});

test('missing Site ID is rejected', () => {
  const data = fixture();
  data.inventory.pop();
  assert.throws(() => reconcileUatSelection(data), /unaccounted|missing/);
});

test('unaccounted Site record is rejected', () => {
  const data = fixture();
  data.inventory.push({ id: 'EXTRA-001', label: 'Unaccounted' });
  assert.throws(() => reconcileUatSelection(data), /unaccounted/);
});

test('selected and retained overlap is rejected', () => {
  const data = fixture();
  data.retainedBacklogCases = undefined;
  data.selection.retainedBacklogCases.push({ id: 'ADM-UAT-001', page: 'Admin login' });
  assert.throws(() => reconcileUatSelection(data), /overlaps backlog/);
});

test('duplicate selected ID is rejected', () => {
  const data = fixture();
  data.selection.selectedCases.push({ id: 'ADM-UAT-001', page: 'Admin login' });
  assert.throws(() => reconcileUatSelection(data), /duplicates/);
});

test('ledger and selection discrepancies are rejected', () => {
  const data = fixture();
  data.ledger.selectedCases[1].id = 'UNKNOWN-001';
  assert.throws(() => reconcileUatSelection(data), /ledgerMissing|ledgerExtra/);
});

test('executed cases cannot be silently approved by the reconciler', () => {
  const data = fixture();
  data.ledger.selectedCases[0].status = 'PASS';
  assert.throws(() => reconcileUatSelection(data), /independent evidence review/);
});

test('candidate identity needs full commit SHA', () => {
  const data = fixture();
  data.ledger.candidateSha = '36e92aff';
  assert.throws(() => reconcileUatSelection(data), /full SHA/);
});

test('Site seed parser rejects malformed or missing collections', () => {
  assert.throws(() => parseSiteSeed('{}'), /literal CarePoint/);
  assert.throws(() => parseSiteSeed('window.CAREPOINT_SEED={}'), /no UAT inventory/);
  assert.deepEqual(parseSiteSeed('window.CAREPOINT_SEED={"uatCases":[],"environmentChecks":[]};'), {
    inventory: [],
    environment: [],
  });
});
