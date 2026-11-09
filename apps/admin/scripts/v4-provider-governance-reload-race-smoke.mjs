import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('apps/admin/components/ProviderGovernanceQueue.tsx', 'utf8');
function between(start, end) {
  assert.equal(source.split(start).length, 2, `unique start: ${start}`);
  assert.equal(source.split(end).length, 2, `unique end: ${end}`);
  return source.split(start)[1].split(end)[0];
}
const loadBody = between('  async function load(ownerGeneration?: number) {', '\n  useEffect(() => { void load();');
const actBody = between('  async function act(row: Onboarding, action: GovernanceAction, credentialId?: string) {', '\n  if (loading) return');
const effect = source.match(/useEffect\(\(\) => \{ void load\(\);(?: return \(\) => \{[^}]+\};)? \}, \[kind, includeFamiliesParam, excludeFamiliesParam\]\);/g);
assert.equal(effect?.length, 1, 'unique effect');
const effectBody = effect[0].slice('useEffect(() => {'.length, effect[0].indexOf('}, [kind'));
const deferred = () => { let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise, resolve, reject}; };
const response = (payload, status=200) => ({status, ok: status >= 200 && status < 300, json: () => Promise.resolve(payload)});
const row = (id, state='PENDING_REVIEW', family='A', kind='DOCTOR') => ({id,state,kind,providerCategory:{family}});
function harness() {
  const state = { rows:[row('X'), row('Y')], page:5, loading:false, error:'', notes:{X:'note'}, working:'', expanded:null, redirects:[] };
  const gets=[], posts=[];
  const set = name => value => { state[name] = typeof value === 'function' ? value(state[name]) : value; };
  const context = { state, gets, posts, loadSequence:{current:0}, lifecycleGeneration:{current:0}, kind:'DOCTOR', includeFamiliesParam:'', excludeFamiliesParam:'', pageSize:1,
    notes:state.notes, copy:{actionFailed:'failed', noteRequired:'note required'}, Error, Set, Array, encodeURIComponent,
    window:{location:{pathname:'/admin',assign:url=>state.redirects.push(url)}},
    messageOf:(p,f)=>p.message || f, clampPage:(p,n,size)=>Math.max(1,Math.min(p,Math.ceil(n/size)||1)),
    setRows:set('rows'), setPage:set('page'), setLoading:set('loading'), setError:set('error'), setNotes:set('notes'), setWorking:set('working'), setExpanded:set('expanded'),
    fetch:(url)=>{ const d=deferred(); (url.endsWith('/action') ? posts : gets).push(d); return d.promise; }
  };
  vm.createContext(context);
  vm.runInContext(`async function load(ownerGeneration) {${loadBody.replace('(payload as Onboarding[])','(payload)')}\nasync function act(row, action, credentialId) {${actBody}\nfunction effect() {${effectBody}}`, context);
  return context;
}
const ids = h => Array.from(h.state.rows, x=>x.id);
const tick = () => new Promise(resolve=>setImmediate(resolve));

for (const action of ['approve','reject']) test(`${action}: older GET cannot resurrect terminal row after reconciliation`, async()=>{
  const h=harness(), a=h.load(), actionPromise=h.act(row('X'),action);
  h.posts[0].resolve(response({})); await tick();
  assert.deepEqual(ids(h),['Y']); assert.equal(h.gets.length,2);
  h.gets[1].resolve(response([row('X','APPROVED'),row('Y')])); await actionPromise;
  h.gets[0].resolve(response([row('X'),row('Y')])); await a;
  assert.deepEqual(ids(h),['Y']); assert.equal(h.state.page,1); assert.equal(h.state.loading,false);
});
test('stale completion cannot hide spinner or redirect', async()=>{
  const h=harness(), a=h.load(), b=h.load();
  h.gets[0].resolve(response({},401)); await a;
  assert.deepEqual(h.state.redirects,[]); assert.equal(h.state.loading,true);
  h.gets[1].resolve(response([row('Y')])); await b; assert.deepEqual(ids(h),['Y']); assert.equal(h.state.loading,false);
});
test('stale success and rejection cannot stop a newer spinner', async()=>{
  for (const reject of [false,true]) { const h=harness(), a=h.load(), b=h.load();
    if(reject) h.gets[0].reject(new Error('old')); else h.gets[0].resolve(response([row('old')]));
    await a; assert.equal(h.state.loading,true); assert.equal(h.state.error,''); assert.deepEqual(ids(h),['X','Y']);
    h.gets[1].resolve(response([row('Y')])); await b;
  }
});
test('failed reconciliation retains terminal dismissal against older GET', async()=>{
  for (const bad of ['network','invalid','non-ok']) { const h=harness(), a=h.load(), action=h.act(row('X'),'approve');
    h.posts[0].resolve(response({})); await tick();
    if(bad==='network') h.gets[1].reject(new Error('reconcile')); else h.gets[1].resolve(bad==='invalid'?response({}):response({message:'reconcile'},500));
    await action; h.gets[0].resolve(response([row('X'),row('Y')])); await a;
    assert.deepEqual(ids(h),['Y']); assert.equal(h.state.error,bad==='invalid'?'failed':'reconcile');
  }
});
test('failed or unauthorized POST and missing note do not dismiss or reload', async()=>{
  for (const variant of ['failed','401','note']) { const h=harness();
    if(variant==='note') { h.notes.X=''; await h.act(row('X'),'reject'); assert.equal(h.state.error,'note required'); }
    else { const action=h.act(row('X'),'approve'); h.posts[0].resolve(variant==='401'?response({},401):response({message:'denied'},403)); await action; }
    assert.deepEqual(ids(h),['X','Y']); assert.equal(h.gets.length,0); assert.equal(h.state.notes.X,variant==='note'?'':'note');
  }
});
test('nonterminal action does not dismiss row', async()=>{
  const h=harness(), action=h.act(row('X'),'request-changes'); h.posts[0].resolve(response({})); await tick();
  assert.deepEqual(ids(h),['X','Y']); h.gets[0].resolve(response([row('X','REQUEST_CHANGES'),row('Y')])); await action;
  assert.deepEqual(ids(h),['X','Y']); assert.equal(h.state.expanded,'X');
});
test('stale JSON cannot overwrite newer success', async()=>{
  const h=harness(), a=h.load(), json=deferred();
  h.gets[0].resolve({status:200,ok:true,json:()=>json.promise}); await tick();
  const b=h.load(); h.gets[1].resolve(response([row('Y')])); await b;
  json.resolve([row('X')]); await a; assert.deepEqual(ids(h),['Y']);
});
test('newest failure survives stale success and rejection', async()=>{
  for (const staleReject of [false,true]) { const h=harness(), a=h.load(), b=h.load();
    h.gets[1].reject(new Error('new failure')); await b;
    if(staleReject) h.gets[0].reject(new Error('old failure')); else h.gets[0].resolve(response([row('X')]));
    await a; assert.equal(h.state.error,'new failure'); assert.deepEqual(ids(h),['X','Y']);
  }
});
test('current response errors and 401 preserve behavior', async()=>{
  for(const variant of ['401','invalid','non-ok','network']) { const h=harness(), a=h.load();
    if(variant==='network') h.gets[0].reject(new Error('network'));
    else h.gets[0].resolve(variant==='401'?response({},401):variant==='invalid'?response({}):response({message:'bad'},500));
    await a; assert.equal(h.state.loading,false);
    if(variant==='401') assert.equal(h.state.redirects.length,1); else assert.equal(h.state.error,variant==='network'?'network':variant==='non-ok'?'bad':'failed');
  }
});
test('cleanup invalidates pending load and replay permits filtered current load', async()=>{
  const h=harness(), cleanup=h.effect(); assert.equal(typeof cleanup,'function'); cleanup();
  h.kind='OTHER_PROVIDER'; h.includeFamiliesParam='A,B'; h.excludeFamiliesParam='B';
  const cleanup2=h.effect(); h.gets[1].resolve(response([row('good','REQUEST_CHANGES','A','OTHER_PROVIDER'),row('wrong','PENDING_REVIEW','B','OTHER_PROVIDER'),row('done','APPROVED','A','OTHER_PROVIDER'),row('kind')])); await tick();
  h.gets[0].resolve(response([row('X')])); await tick();
  assert.deepEqual(ids(h),['good']); assert.equal(h.state.page,1); assert.equal(h.state.loading,false); cleanup2();
});
