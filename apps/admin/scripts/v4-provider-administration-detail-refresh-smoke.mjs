import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../components/ProfessionalAdministrationCenter.tsx', import.meta.url), 'utf8');

function balancedFunction(name) {
  const marker = `async function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `Missing ${marker}`);
  assert.equal(source.indexOf(marker, start + marker.length), -1, `Duplicate ${marker}`);
  const open = source.indexOf('{', start + marker.length);
  assert.notEqual(open, -1, `Missing body for ${name}`);
  let depth = 0;
  let quote = '';
  for (let i = open; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '\'' || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  assert.fail(`Unterminated ${name}`);
}

function headerAction() {
  const matches = [...source.matchAll(/<button className="secondary-button" onClick=\{\(\)=>void (load|refresh)\(\)\}>\{t\.refresh\}<\/button>/g)];
  assert.equal(matches.length, 1, 'Expected exactly one explicit header Refresh button');
  const searchForm = source.match(/<form onSubmit=\{e=>\{e\.preventDefault\(\);setPage\(1\);void load\(1,pageSize\);\}\}/g);
  assert.equal(searchForm?.length, 1, 'Search submit must keep its existing list-only action');
  return matches[0][1];
}

const archivedDetail = {
  id: 'provider-a', displayName: 'Provider A', status: 'ACTIVE',
  credentials: [{ id: 'credential-a', type: 'medical-license', documents: [{ id: 'doc-1', fileName: 'approved-license.pdf' }] }],
};

function makeScenario({ noSelection = false, failDetail = false, failList = false, deferDetail = null } = {}) {
  const originalDetail = noSelection ? null : { id: 'provider-a', displayName: 'Provider A', status: 'DRAFT', credentials: [] };
  const state = {
    rows: [{ id: 'old-list' }], detail: originalDetail,
    selectedId: noSelection ? '' : 'provider-a', messages: [],
    profile: { displayName: 'unsaved display', legalName: 'unsaved legal', contactPhone: 'unsaved phone' },
    accountStatus: 'SUSPENDED', providerStatus: 'INACTIVE', reason: 'unsaved reason',
    draftWrites: [], requestedPaths: [], busy: [], page: 1, total: 0,
  };
  const draftSetter = name => value => { state.draftWrites.push(name); state[name] = value; };
  const context = {
    URLSearchParams, Number, Array, String,
    kind: 'DOCTOR', page: 1, pageSize: 10, query: '',
    includeFamiliesParam: '', excludeFamiliesParam: '',
    detail: originalDetail,
    clampPage: (targetPage, total, size) => Math.max(1, Math.min(targetPage, Math.ceil(total / size) || 1)),
    setBusy: value => { state.busy.push(value); },
    setRows: value => { state.rows = value; },
    setTotal: value => { state.total = value; },
    setPage: value => { state.page = value; },
    setMessage: value => { state.messages.push(value); },
    setDetail: update => { state.detail = typeof update === 'function' ? update(state.detail) : update; context.detail = state.detail; },
    setSelectedId: draftSetter('selectedId'),
    setProfile: draftSetter('profile'),
    setAccountStatus: draftSetter('accountStatus'),
    setProviderStatus: draftSetter('providerStatus'),
    setReason: draftSetter('reason'),
    request: async path => {
      state.requestedPaths.push(path);
      if (path.startsWith('/api/admin/provider-administration?')) {
        if (failList) throw new Error('list unavailable');
        return { items: [archivedDetail], total: 1 };
      }
      if (path === '/api/admin/provider-administration/provider-a') {
        if (failDetail) throw new Error('detail unavailable');
        if (deferDetail) return deferDetail;
        return archivedDetail;
      }
      throw new Error(`Unexpected request: ${path}`);
    },
  };
  const realFunctions = [balancedFunction('load')];
  if (source.includes('async function refresh(')) realFunctions.push(balancedFunction('refresh'));
  vm.createContext(context);
  vm.runInContext(realFunctions.join('\n'), context, { timeout: 1000, filename: 'ProfessionalAdministrationCenter.actual-functions.tsx' });
  const action = headerAction();
  assert.equal(typeof context[action], 'function', `Unimplemented ${action} header action`);
  return { state, context, invoke: () => context[action]() };
}

test('explicit header refresh updates selected archived documents and preserves all drafts', async () => {
  const { state, invoke } = makeScenario();
  await invoke();
  assert.equal(state.rows[0]?.id, 'provider-a', 'real load() must update the list');
  assert.equal(state.detail?.credentials[0]?.documents[0]?.fileName, 'approved-license.pdf', 'selected details must become current');
  assert.deepEqual(state.profile, { displayName: 'unsaved display', legalName: 'unsaved legal', contactPhone: 'unsaved phone' });
  assert.equal(state.accountStatus, 'SUSPENDED');
  assert.equal(state.providerStatus, 'INACTIVE');
  assert.equal(state.reason, 'unsaved reason');
  assert.deepEqual(state.draftWrites, [], 'Refresh must not reset draft editors or selection');
  assert.deepEqual(state.requestedPaths, [
    '/api/admin/provider-administration?class=DOCTOR&page=1&pageSize=10',
    '/api/admin/provider-administration/provider-a',
  ]);
});

test('failed selected-detail read preserves prior detail and unsaved drafts while reporting error', async () => {
  const { state, invoke } = makeScenario({ failDetail: true });
  const previous = state.detail;
  await invoke();
  assert.equal(state.detail, previous);
  assert.deepEqual(state.draftWrites, []);
  assert.equal(state.profile.displayName, 'unsaved display');
  assert.equal(state.reason, 'unsaved reason');
  assert.ok(state.messages.some(message => message.includes('detail unavailable')));
});

test('header with no selected detail refreshes only the list', async () => {
  const { state, invoke } = makeScenario({ noSelection: true });
  await invoke();
  assert.equal(state.rows[0]?.id, 'provider-a');
  assert.equal(state.detail, null);
  assert.equal(state.requestedPaths.length, 1);
  assert.deepEqual(state.draftWrites, []);
});

test('old detail response never overwrites newly selected provider', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const { state, invoke } = makeScenario({ deferDetail: pending });
  const running = invoke();
  state.detail = { id: 'provider-b', credentials: [{ id: 'credential-b' }] };
  finish(archivedDetail);
  await running;
  assert.ok(state.requestedPaths.includes('/api/admin/provider-administration/provider-a'), 'Refresh must actually request the previous selected detail');
  assert.equal(state.detail?.id, 'provider-b');
  assert.equal(state.detail?.credentials[0]?.id, 'credential-b');
  assert.deepEqual(state.draftWrites, []);
});

test('handled list failure does not block selected-detail refresh', async () => {
  const { state, invoke } = makeScenario({ failList: true });
  await invoke();
  assert.equal(state.rows[0]?.id, 'old-list', 'failed list request should not rewrite rows');
  assert.equal(state.detail?.credentials[0]?.documents[0]?.fileName, 'approved-license.pdf');
  assert.ok(state.messages.some(message => message.includes('list unavailable')));
  assert.equal(state.requestedPaths.length, 2);
  assert.deepEqual(state.draftWrites, []);
});
