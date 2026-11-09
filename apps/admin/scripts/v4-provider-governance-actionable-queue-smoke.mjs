import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

// Limited Node18 source/model contract: extracted actual TSX callback executes
// with synthetic rows. This is not a React/browser, backend or clinical UAT.
const source = readFileSync(new URL('../components/ProviderGovernanceQueue.tsx', import.meta.url), 'utf8');

function onlyMatch(haystack, pattern, owner) {
  const matches = [...haystack.matchAll(pattern)];
  assert.equal(matches.length, 1, `${owner}: expected exactly one source owner`);
  return matches[0];
}

const loadStart = onlyMatch(source, /async function load\(ownerGeneration\?: number\)\s*\{/g, 'load').index;
const useEffectStart = source.indexOf('\n  useEffect(', loadStart);
assert.ok(useEffectStart > loadStart, 'load must end before the existing effect');
const loadSource = source.slice(loadStart, useEffectStart);
const filterBody = onlyMatch(
  loadSource,
  /const\s+next\s*=\s*\(payload\s+as\s+Onboarding\[\]\)\.filter\(\(item\)\s*=>\s*\{([\s\S]*?)\n\s*\}\);\s*setRows\(next\);/g,
  'load payload filter feeding setRows',
)[1];

const actualPredicate = (kind, includeFamilies = [], excludeFamilies = []) =>
  runInNewContext(`(item) => { ${filterBody} }`, {
    kind,
    includeSet: new Set(includeFamilies),
    excludeSet: new Set(excludeFamilies),
  });

function visibleIds(rows, kind = 'DOCTOR', includes = [], excludes = []) {
  return rows.filter(actualPredicate(kind, includes, excludes)).map((row) => row.id);
}

function row(id, state, kind = 'DOCTOR', family = 'clinic') {
  return { id, state, kind, providerCategory: family === null ? null : { family } };
}

test('review queue includes only pending-review and request-changes states', () => {
  const payload = [
    row('pending', 'PENDING_REVIEW'),
    row('changes', 'REQUEST_CHANGES'),
    row('draft', 'DRAFT'),
    row('approved', 'APPROVED'),
    row('rejected', 'REJECTED'),
    row('unexpected', 'UNKNOWN'),
    row('missing', undefined),
  ];
  assert.deepEqual(visibleIds(payload), ['pending', 'changes']);
});

test('wrong kind never enters the actionable queue', () => {
  const payload = [
    row('doctor', 'PENDING_REVIEW', 'DOCTOR'),
    row('other', 'PENDING_REVIEW', 'OTHER_PROVIDER'),
    row('other-changes', 'REQUEST_CHANGES', 'OTHER_PROVIDER'),
  ];
  assert.deepEqual(visibleIds(payload, 'DOCTOR'), ['doctor']);
  assert.deepEqual(visibleIds(payload, 'OTHER_PROVIDER'), ['other', 'other-changes']);
});

test('category family include and exclude rules remain active', () => {
  const payload = [
    row('clinic', 'PENDING_REVIEW', 'OTHER_PROVIDER', 'clinic'),
    row('air', 'REQUEST_CHANGES', 'OTHER_PROVIDER', 'air'),
    row('none', 'PENDING_REVIEW', 'OTHER_PROVIDER', null),
    row('closed', 'APPROVED', 'OTHER_PROVIDER', 'clinic'),
  ];
  assert.deepEqual(visibleIds(payload, 'OTHER_PROVIDER'), ['clinic', 'air', 'none']);
  assert.deepEqual(visibleIds(payload, 'OTHER_PROVIDER', ['clinic']), ['clinic']);
  assert.deepEqual(visibleIds(payload, 'OTHER_PROVIDER', [], ['air']), ['clinic', 'none']);
  assert.deepEqual(visibleIds(payload, 'OTHER_PROVIDER', ['clinic', 'air'], ['air']), ['clinic']);
});

test('final state returned on reload disappears from the actionable queue', () => {
  const draft = row('application', 'PENDING_REVIEW');
  assert.deepEqual(visibleIds([draft]), ['application']);
  const persisted = { ...draft, state: 'APPROVED' };
  assert.deepEqual(visibleIds([persisted]), []);
  const rejected = { ...draft, state: 'REJECTED' };
  assert.deepEqual(visibleIds([rejected]), []);
});

test('queue retains server reload and existing row flow', () => {
  assert.match(loadSource, /setRows\(next\);\s*setPage\(\(value\)\s*=>\s*clampPage\(value,\s*next\.length,\s*pageSize\)\)/);
  const act = onlyMatch(
    source,
    /async function act\(row: Onboarding, action: GovernanceAction, credentialId\?: string\)\s*\{([\s\S]*?)\n\s*\}\s*\n\s*if\s*\(loading\)/g,
    'governance action',
  )[1];
  assert.match(act, /if \(!response\.ok\) throw[\s\S]*?await load\(owner\);\s*if \(!current\(\)\) return;\s*setExpanded\(/);
});

const actBody = onlyMatch(source, /async function act\(row: Onboarding, action: GovernanceAction, credentialId\?: string\)\s*\{([\s\S]*?)\n\s*\}\s*\n\s*if\s*\(loading\)/g, 'governance action callback')[1];

function actionHarness(status = 200) {
  const state = { rows: [row('case', 'PENDING_REVIEW'), row('other', 'PENDING_REVIEW')], notes: { case: 'review note' }, error: '', loads: 0, redirects: [] };
  const context = {
    lifecycleGeneration: { current: 0 }, notes: state.notes, copy: { noteRequired: 'required', actionFailed: 'action failed' },
    setRows: update => { state.pendingUpdate = update; },
    setNotes: update => { state.notes = update(state.notes); },
    setError: value => { state.error = value; },
    setExpanded: () => {}, setWorking: () => {},
    load: async () => { state.loads++; try { throw new Error('reload failed'); } catch (error) { state.error = error.message; } },
    fetch: async () => { if (status === 'network') throw new Error('network'); return { status, ok: status >= 200 && status < 300, json: async () => ({}) }; },
    messageOf: (_, fallback) => fallback,
    window: { location: { pathname: '/governance', assign: url => state.redirects.push(url) } },
  };
  return { state, act: runInNewContext('(async function(row, action, credentialId) {' + actBody + '})', context) };
}

test('successful terminal actions dismiss only their row before a failed reload', async () => {
  for (const action of ['approve', 'reject']) {
    const { state, act } = actionHarness();
    await act({ id: 'case' }, action);
    assert.equal(typeof state.pendingUpdate, 'function', action);
    state.rows = state.pendingUpdate(state.rows);
    assert.deepEqual(state.rows.map(item => item.id), ['other'], action);
    assert.equal(state.loads, 1, action);
    assert.equal(state.error, 'reload failed', action);
  }
});

test('failed and unauthorized terminal actions preserve the row and note without reload', async () => {
  for (const status of [403, 409, 500, 401, 'network']) {
    for (const action of ['approve', 'reject']) {
      const { state, act } = actionHarness(status);
      await act({ id: 'case' }, action);
      assert.equal(state.pendingUpdate, undefined);
      assert.deepEqual(state.rows.map(item => item.id), ['case', 'other']);
      assert.equal(state.notes.case, 'review note');
      assert.equal(state.loads, 0);
      assert.equal(state.redirects.length, status === 401 ? 1 : 0);
    }
  }
});

test('successful nonterminal actions do not locally dismiss their row', async () => {
  for (const action of ['request-changes', 'credential-verify', 'credential-reject']) {
    const { state, act } = actionHarness();
    await act({ id: 'case' }, action, action.startsWith('credential-') ? 'credential' : undefined);
    assert.equal(state.pendingUpdate, undefined, action);
    assert.deepEqual(state.rows.map(item => item.id), ['case', 'other'], action);
    assert.equal(state.loads, 1, action);
  }
});
