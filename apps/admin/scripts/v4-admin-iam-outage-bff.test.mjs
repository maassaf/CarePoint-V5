import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

// Execute checked production functions, without importing the application graph.
const api = readFileSync(new URL('../lib/admin-api.ts', import.meta.url), 'utf8');
const auth = readFileSync(new URL('../lib/admin-auth.ts', import.meta.url), 'utf8');
function once(s, before, after) {
  const i = s.indexOf(before);
  assert.notEqual(i, -1, `missing: ${before}`);
  assert.equal(s.indexOf(before, i + before.length), -1, `ambiguous: ${before}`);
  return s.slice(0, i) + after + s.slice(i + before.length);
}
function block(s, start, end) {
  const i = s.indexOf(start), j = end === null ? s.length : s.indexOf(end);
  assert.ok(i >= 0 && j > i && s.indexOf(start, i + start.length) === -1);
  if (end !== null) assert.equal(s.indexOf(end, j + end.length), -1);
  const result = s.slice(i, j).trimEnd();
  assert.ok(result.endsWith('\n}'));
  return result;
}
let json = block(api, 'export async function forwardAdminJson(', '\nexport async function forwardAdminBinary(');
json = once(json, 'export async function forwardAdminJson(request: NextRequest, path: string, options: ForwardOptions = {})', 'async function forwardAdminJson(request, path, options = {})');
json = once(json, 'let backend: Response;', 'let backend;');
json = once(json, 'let text: string;', 'let text;');
json = once(json, 'let payload: unknown = {};', 'let payload = {};');
json = once(json, 'JSON.parse(text) as unknown', 'JSON.parse(text)');
let binary = block(api, 'export async function forwardAdminBinary(', '\nasync function resolveAdminAccess(');
binary = once(binary, 'export async function forwardAdminBinary(\n  request: NextRequest,\n  path: string,\n  options: ForwardOptions = {},\n)', 'async function forwardAdminBinary(\n  request,\n  path,\n  options = {},\n)');
binary = once(binary, 'let backend: Response;', 'let backend;');
binary = once(binary, 'JSON.parse(text) as { message?: unknown }', 'JSON.parse(text)');
binary = once(binary, 'let bytes: Uint8Array;', 'let bytes;');
let access = block(api, 'async function resolveAdminAccess(', null);
const oldSig = 'async function resolveAdminAccess(request: NextRequest): Promise<{ accessToken: string | null; rotatedTokens?: AdminSessionTokens }>';
const newSig = 'async function resolveAdminAccess(request: NextRequest): Promise<AdminAccessResult>';
assert.equal(Number(access.includes(oldSig)) + Number(access.includes(newSig)), 1);
access = once(access, access.includes(oldSig) ? oldSig : newSig, 'async function resolveAdminAccess(request)');
let noStore = block(auth, 'export function noStore<', '\nexport function publicAuthError(');
noStore = once(noStore, 'export function noStore<T extends NextResponse>(response: T): T', 'function noStore(response)');
const script = new vm.Script([json, binary, access, noStore, '({ forwardAdminJson, forwardAdminBinary })'].join('\n'));
class AdminAuthError extends Error { constructor(status, message) { super(message); this.status = status; } }
class NextResponse extends Response {
  static json(payload, init = {}) { return new NextResponse(JSON.stringify(payload), { ...init, headers: { 'content-type': 'application/json' } }); }
}
const rotated = { accessToken: 'rotated', refreshToken: 'new-refresh' };
function harness({ cookies = { accessToken: 'access', refreshToken: 'refresh' }, validation, refresh, origin = true, backendStatus = 200, backendError = false, malformed = false, readerError = false } = {}) {
  const events = [], calls = [], mutations = [];
  const backend = new Response(malformed ? '{private' : JSON.stringify({ message: 'backend' }), { status: backendStatus, headers: { 'content-type': 'application/json', 'x-private': 'not-forwarded' } });
  const context = vm.createContext({ NextResponse, Uint8Array, AdminAuthError,
    isTrustedSameOrigin: () => { events.push('origin'); return origin; },
    readAdminCookies: () => { events.push('read'); return cookies; },
    validateCarePointAdmin: async () => { events.push('validate'); if (validation) throw validation; },
    refreshCarePointAdmin: async () => { events.push('refresh'); if (refresh instanceof Error || refresh?.status) throw refresh; return { tokens: rotated }; },
    adminBackendFetch: async (path, options) => { events.push('fetch'); calls.push({ path, options }); if (backendError) throw new Error('offline'); return backend; },
    readBoundedAdminBackendText: async r => { if (readerError) throw new Error('bounded'); return r.text(); },
    readBoundedAdminBackendBytes: async r => { if (readerError) throw new Error('bounded'); return new Uint8Array(await r.arrayBuffer()); },
    clearAdminCookies: r => { mutations.push(['clear', r]); },
    writeAdminCookies: (r, tokens) => { mutations.push(['write', r, tokens]); },
  }, { codeGeneration: { strings: false, wasm: false } });
  return { ...script.runInContext(context), events, calls, mutations };
}
const outage = () => new AdminAuthError(503, 'secret-iam-endpoint-and-token');
for (const method of ['forwardAdminJson', 'forwardAdminBinary']) {
  for (const [name, config, expectedEvents] of [
    ['validation', { validation: outage() }, ['read', 'validate']],
    ['refresh only', { cookies: { refreshToken: 'refresh' }, refresh: outage() }, ['read', 'refresh']],
    ['expired then refresh', { validation: new AdminAuthError(401, 'expired'), refresh: outage() }, ['read', 'validate', 'refresh']],
  ]) test(`${method}: ${name} 503 preserves cookies and avoids backend`, async () => {
    const h = harness(config), r = await h[method]({}, '/resource');
    assert.equal(r.status, 503);
    assert.match(r.headers.get('content-type'), /^application\/json/);
    assert.equal(r.headers.get('cache-control'), 'private, no-store, max-age=0');
    assert.equal(r.headers.get('pragma'), 'no-cache');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('set-cookie'), null);
    assert.doesNotMatch(await r.clone().text(), /secret|endpoint|token|refresh/i);
    assert.deepEqual(await r.json(), {
      message: 'CarePoint authentication is temporarily unavailable.',
    });
    assert.deepEqual(h.events, expectedEvents); assert.deepEqual(h.calls, []); assert.deepEqual(h.mutations, []);
  });
  test(`${method}: successful access and rotation preserve forwarding`, async () => {
    for (const config of [{}, { validation: new AdminAuthError(401, 'expired') }]) {
      const h = harness(config), r = await h[method]({}, '/resource');
      assert.equal(r.status, 200); assert.equal(h.calls.length, 1);
      assert.equal(h.calls[0].options.headers.authorization, config.validation ? 'Bearer rotated' : 'Bearer access');
      assert.deepEqual(h.mutations.map(x => x[0]), config.validation ? ['write'] : []);
      if (config.validation) { assert.equal(h.mutations[0][1], r); assert.equal(h.mutations[0][2], rotated); }
      if (method === 'forwardAdminJson') assert.deepEqual(await r.json(), { message: 'backend' });
      else { assert.equal(await r.text(), '{"message":"backend"}'); assert.equal(r.headers.get('x-private'), null); }
    }
  });
  test(`${method}: missing and non-outage failures remain 401`, async () => {
    for (const config of [ { cookies: {} }, { cookies: { accessToken: 'access' }, validation: new Error('ordinary') }, { cookies: { accessToken: 'access' }, validation: { status: 503 } }, { cookies: { accessToken: 'access' }, validation: new AdminAuthError(403, 'denied') }, { cookies: { refreshToken: 'refresh' }, refresh: new AdminAuthError(403, 'denied') }, { cookies: { refreshToken: 'refresh' }, refresh: { status: 503 } }, { cookies: { refreshToken: 'refresh' }, refresh: new Error('ordinary') } ]) {
      const h = harness(config), r = await h[method]({}, '/resource');
      assert.equal(r.status, 401); assert.deepEqual(h.mutations.map(x => x[0]), ['clear']); assert.equal(h.mutations[0][1], r); assert.equal(h.calls.length, 0);
    }
  });
  test(`${method}: non-outage validation errors still try refresh`, async () => {
    for (const validation of [new Error('ordinary'), { status: 503 }, new AdminAuthError(403, 'denied')]) {
      const h = harness({ validation }), r = await h[method]({}, '/resource');
      assert.equal(r.status, 200); assert.deepEqual(h.events, ['read', 'validate', 'refresh', 'fetch']);
      assert.equal(h.calls[0].options.headers.authorization, 'Bearer rotated');
      assert.deepEqual(h.mutations.map(x => x[0]), ['write']); assert.equal(h.mutations[0][1], r);
    }
  });
  test(`${method}: same-origin gate precedes IAM`, async () => {
    const h = harness({ origin: false, validation: outage() }), r = await h[method]({}, '/resource', { requireSameOrigin: true });
    assert.equal(r.status, 403); assert.deepEqual(h.events, ['origin']); assert.deepEqual(h.mutations, []);
  });
  test(`${method}: backend statuses and safe failure handling remain unchanged`, async () => {
    for (const status of [401, 403, 503]) {
      const h = harness({ backendStatus: status }), r = await h[method]({}, '/resource');
      assert.equal(r.status, status); assert.deepEqual(await r.json(), { message: 'backend' });
      assert.deepEqual(h.mutations.map(x => x[0]), status === 401 ? ['clear'] : []); assert.equal(h.calls.length, 1);
    }
    for (const config of [{ backendError: true }, { readerError: true }, { malformed: true, backendStatus: 403 }]) {
      const h = harness(config), r = await h[method]({}, '/resource');
      assert.equal(r.status, config.backendError ? 503 : config.readerError ? 502 : 403);
      assert.doesNotMatch(await r.text(), /private|bounded|offline/);
    }
  });
}
