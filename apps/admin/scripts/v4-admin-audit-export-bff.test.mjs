import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Synthetic source-method regression only: not Next/IAM/browser or live-export UAT.
// Read exactly these two allowed sources; never import their dependency graphs.
const apiSource = readFileSync(new URL("../lib/admin-api.ts", import.meta.url), "utf8");
const routeSource = readFileSync(new URL("../app/api/admin/b6/[...segments]/route.ts", import.meta.url), "utf8");

function uniqueIndex(source, marker, label) {
  const index = source.indexOf(marker);
  assert.notEqual(index, -1, label + ": missing checked boundary");
  assert.equal(source.indexOf(marker, index + marker.length), -1, label + ": ambiguous boundary");
  return index;
}

function between(source, start, end, label) {
  const first = uniqueIndex(source, start, label);
  const last = end === null ? source.length : uniqueIndex(source, end, label);
  assert.ok(first < last, label + ": reordered boundaries");
  const block = source.slice(first, last).trimEnd();
  assert.ok(block.endsWith("\n}"), label + ": incomplete function");
  return block;
}

// Each erasure is exact, occurs once, and removes only a named TS annotation
// or export keyword. Unknown syntax stays intact and fails vm.Script compilation.
function eraseOnce(source, before, after) {
  const index = uniqueIndex(source, before, "TypeScript erasure");
  return source.slice(0, index) + after + source.slice(index + before.length);
}

let binaryCode = between(apiSource,
  "export async function forwardAdminBinary(\n",
  "\nasync function resolveAdminAccess(", "binary");
binaryCode = eraseOnce(binaryCode,
  "export async function forwardAdminBinary(\n  request: NextRequest,\n  path: string,\n  options: ForwardOptions = {},\n)",
  "async function forwardAdminBinary(\n  request,\n  path,\n  options = {},\n)");
binaryCode = eraseOnce(binaryCode, "let backend: Response;", "let backend;");
binaryCode = eraseOnce(binaryCode, "JSON.parse(text) as { message?: unknown }", "JSON.parse(text)");
binaryCode = eraseOnce(binaryCode, "let bytes: Uint8Array;", "let bytes;");
let accessCode = between(apiSource, "async function resolveAdminAccess(", null, "access");
accessCode = eraseOnce(accessCode,
  "async function resolveAdminAccess(request: NextRequest): Promise<AdminAccessResult>",
  "async function resolveAdminAccess(request)");

const routeParts = [
  ["export async function GET(", "\nexport async function POST(",
    "export async function GET(request: NextRequest, context: RouteContext)",
    "async function GET(request, context)"],
  ["function resolveGet(", "\nfunction resolvePost(",
    "function resolveGet(segments: string[], query: URLSearchParams): string | null",
    "function resolveGet(segments, query)"],
  ["function resolveAuditDownload(", "\nfunction safeId(",
    "function resolveAuditDownload(segments: string[], query: URLSearchParams): string | null",
    "function resolveAuditDownload(segments, query)"],
  ["function safeId(", "\nfunction cleanText(",
    "function safeId(value: string | undefined): value is string", "function safeId(value)"],
  ["function cleanText(", "\nfunction cleanCode(",
    "function cleanText(value: string | null, max: number): string | null", "function cleanText(value, max)"],
  ["function cleanCode(", "\nfunction cleanEnum(",
    "function cleanCode(value: string | null): string | null", "function cleanCode(value)"],
  ["function cleanEnum(", "\nfunction cleanLimit(",
    "function cleanEnum(value: string | null, allowed: string[]): string | null", "function cleanEnum(value, allowed)"],
  ["function cleanLimit(", "\nfunction invalid(",
    "function cleanLimit(value: string | null, min: number, max: number): string | null",
    "function cleanLimit(value, min, max)"],
  ["function invalid(", null,
    "function invalid(message: string, status = 400)", "function invalid(message, status = 400)"],
];
let previous = -1;
const routeCode = routeParts.map(([start, end, before, after]) => {
  const position = uniqueIndex(routeSource, start, start);
  assert.ok(position > previous, "route functions must remain ordered");
  previous = position;
  return eraseOnce(between(routeSource, start, end, start), before, after);
}).join("\n\n");
const safeIdMarker = 'const SAFE_ID = /^[A-Za-z0-9_.:-]{1,180}$/;';
const safeIdOffset = uniqueIndex(routeSource, safeIdMarker, "SAFE_ID");
const safeIdLine = routeSource.slice(safeIdOffset, safeIdOffset + safeIdMarker.length);
const executable = [binaryCode, accessCode, safeIdLine, routeCode].join("\n\n");
assert.doesNotMatch(executable, /^\s*(?:import|export)\b|\b(?:require|fetch)\s*\(|\bprocess\s*\./m);
assert.deepEqual(
  [...executable.matchAll(/^(?:async )?function (\w+)\(/gm)].map((match) => match[1]),
  ["forwardAdminBinary", "resolveAdminAccess", "GET", "resolveGet",
    "resolveAuditDownload", "safeId", "cleanText", "cleanCode", "cleanEnum", "cleanLimit", "invalid"],
);
const script = new vm.Script('"use strict";\n' + executable
  + "\nObject.freeze({ forwardAdminBinary, resolveAdminAccess, GET, resolveAuditDownload, safeId });",
{ filename: "checked-admin-audit-export-source.js" });

const DOWNLOAD = "/admin/audit-exports/export-15/download?token=" + "a".repeat(40);
const ACCEPT = "text/csv, application/x-ndjson;q=0.9, application/octet-stream;q=0.8";
const CSV = Uint8Array.from([239, 187, 191, 105, 100, 44, 110, 97, 109, 101, 13, 10, 49, 44, 65, 13, 10]);
const ROTATED = Object.freeze({
  accessToken: "synthetic-rotated-access",
  refreshToken: "synthetic-rotated-refresh",
});

class MockNextResponse extends Response {
  static json(payload, init = {}) {
    return new MockNextResponse(JSON.stringify(payload), {
      ...init, headers: { "content-type": "application/json", ...init.headers },
    });
  }
}

class AdminAuthError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function harness({
  cookies = { accessToken: "synthetic-access" },
  validationFails = false,
  refreshTokens,
  backend = new Response(CSV, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="audit-export.csv"',
    },
  }),
  byteReaderFails = false,
} = {}) {
  const events = [];
  const calls = [];
  const cookieActions = [];
  const request = Object.freeze({ synthetic: true });
  const dependencies = {
    AdminAuthError,
    NextResponse: MockNextResponse,
    Uint8Array,
    URLSearchParams,
    readAdminCookies(received) {
      assert.ok(received === request || received.nextUrl?.searchParams instanceof URLSearchParams);
      events.push("read");
      return cookies;
    },
    async validateCarePointAdmin(token) {
      events.push("validate");
      assert.equal(token, cookies.accessToken);
      if (validationFails) throw new Error("synthetic validation rejection");
    },
    async refreshCarePointAdmin(token) {
      events.push("refresh");
      assert.equal(token, cookies.refreshToken);
      if (!refreshTokens) throw new Error("synthetic refresh rejection");
      return { tokens: refreshTokens };
    },
    async adminBackendFetch(path, options) {
      events.push("fetch");
      calls.push({ path, options: JSON.parse(JSON.stringify(options)) });
      assert.equal(calls.length, 1, "no implicit retry or extra backend request");
      return backend;
    },
    async readBoundedAdminBackendText(received) {
      events.push("text");
      assert.equal(received, backend, "bounded text reader receives backend response");
      return received.text();
    },
    async readBoundedAdminBackendBytes(received) {
      events.push("bytes");
      assert.equal(received, backend, "bounded byte reader receives backend response");
      if (byteReaderFails) throw new Error("synthetic size limit");
      const bytes = new Uint8Array(await received.arrayBuffer());
      // Exercise the real proxy copy with a non-zero-offset bounded-reader view.
      const padded = new Uint8Array(bytes.byteLength + 4);
      padded.set(bytes, 2);
      return padded.subarray(2, 2 + bytes.byteLength);
    },
    writeAdminCookies(response, tokens) {
      assert.ok(response instanceof Response);
      events.push("write");
      cookieActions.push({ action: "write", response, tokens });
    },
    clearAdminCookies(response) {
      assert.ok(response instanceof Response);
      events.push("clear");
      cookieActions.push({ action: "clear", response });
    },
    noStore(response) {
      events.push("noStore");
      return response;
    },
    isTrustedSameOrigin() {
      assert.fail("GET export must not require an unconfigured origin dependency");
    },
    forwardAdminJson() {
      assert.fail("signed download must never fall through to the JSON proxy");
    },
  };
  const context = vm.createContext(dependencies, {
    codeGeneration: { strings: false, wasm: false },
  });
  assert.equal(vm.runInContext("typeof fetch + ':' + typeof process + ':' + typeof require", context),
    "undefined:undefined:undefined", "no network, host process or module loader is injected");
  const functions = script.runInContext(context, { timeout: 1000 });
  assert.deepEqual(events, [], "loading checked function declarations has no side effects");
  return { ...functions, request, events, calls, cookieActions };
}

function assertOutbound(h, token, path = DOWNLOAD) {
  assert.deepEqual(h.calls, [{
    path,
    options: { method: "GET", headers: { accept: ACCEPT, authorization: "Bearer " + token } },
  }]);
}

function assertCookieActions(h, response, actions) {
  assert.deepEqual(h.cookieActions.map(({ action }) => action), actions);
  for (const action of h.cookieActions) {
    assert.equal(action.response, response, "cookie operations target returned response");
    if (action.action === "write") assert.equal(action.tokens, ROTATED);
  }
}

async function assertJson(response, status, message) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("content-disposition"), null);
  assert.deepEqual(await response.json(), { message });
}

// Catches signed-route validation/encoding bypass or accidental JSON forwarding.
test("signed GET executes actual resolver, validates ID/token bounds and reaches only binary forwarding", async () => {
  for (const [id, token, expected] of [
    ["export-15", "a".repeat(40), DOWNLOAD],
    ["audit:15", "B_-".repeat(33) + "B",
      "/admin/audit-exports/audit%3A15/download?token=" + "B_-".repeat(33) + "B"],
    ["x".repeat(180), "a".repeat(40),
      "/admin/audit-exports/" + "x".repeat(180) + "/download?token=" + "a".repeat(40)],
  ]) {
    const h = harness();
    // Optional unrelated query fields and refresh cookie are deliberately omitted.
    const request = { nextUrl: { searchParams: new URLSearchParams({ token: " " + token + " " }) } };
    const response = await h.GET(request, { params: Promise.resolve({ segments: ["audit-exports", id, "download"] }) });
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), CSV);
    assertOutbound(h, "synthetic-access", expected);
    assert.deepEqual(h.events, ["read", "validate", "fetch", "bytes"]);
    assertCookieActions(h, response, []);
  }
  const invalid = [
    { id: "", token: "a".repeat(40) },
    { id: "x".repeat(181), token: "a".repeat(40) },
    { id: "bad/id", token: "a".repeat(40) },
    { id: "bad\nid", token: "a".repeat(40) },
    { id: undefined, token: "a".repeat(40) },
    { id: "export-15", token: "a".repeat(39) },
    { id: "export-15", token: "a".repeat(101) },
    { id: "export-15", token: "a".repeat(39) + "+" },
    { id: "export-15", token: "a".repeat(20) + "\n" + "a".repeat(20) },
    { id: "export-15", token: "" },
    { id: "export-15" },
  ];
  for (const { id, token } of invalid) {
    const h = harness();
    const query = new URLSearchParams(token === undefined ? {} : { token });
    assert.equal(h.resolveAuditDownload(["audit-exports", id, "download"], query), null);
    const response = await h.GET({ nextUrl: { searchParams: query } },
      { params: Promise.resolve({ segments: ["audit-exports", id, "download"] }) });
    await assertJson(response, 400, "Unsupported B6 governance read route.");
    assert.deepEqual(h.calls, []);
    assert.deepEqual(h.events, ["noStore"]);
    assertCookieActions(h, response, []);
  }
  const h = harness();
  for (const segments of [
    ["audit-exports", "export-15"],
    ["audit-exports", "export-15", "download", "extra"],
    ["other", "export-15", "download"],
    ["audit-exports", "export-15", "other"],
  ]) {
    assert.equal(h.resolveAuditDownload(segments, new URLSearchParams({ token: "a".repeat(40) })), null);
  }
});

// Catches missing-auth forwarding or omitted cookie clearing.
test("missing cookies return local 401, clear cookies and never call backend", async () => {
  const h = harness({ cookies: {} });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  await assertJson(response, 401, "Administrator authentication is required.");
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.events, ["read", "clear", "noStore"]);
  assertCookieActions(h, response, ["clear"]);
});

// Catches fallback to an expired access token after refresh rejection.
test("failed validation and failed refresh stay local 401 without forwarding expired access", async () => {
  const h = harness({
    cookies: { accessToken: "synthetic-expired", refreshToken: "synthetic-refresh" },
    validationFails: true,
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  await assertJson(response, 401, "Administrator authentication is required.");
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.events, ["read", "validate", "refresh", "clear", "noStore"]);
  assertCookieActions(h, response, ["clear"]);
});

// Catches upstream 401 being replaced with the local-auth message or read as bytes.
test("valid access preserves upstream 401 message via bounded text and clears cookies", async () => {
  const h = harness({
    backend: new Response('{"message":"Synthetic export authorization denied."}', { status: 401 }),
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  await assertJson(response, 401, "Synthetic export authorization denied.");
  assertOutbound(h, "synthetic-access");
  assert.deepEqual(h.events, ["read", "validate", "fetch", "text", "clear", "noStore"]);
  assertCookieActions(h, response, ["clear"]);
});

// Catches byte corruption, wrong outbound authorization or extra header copying.
// Type/disposition are forwarded (not sanitized); only these synthetic values are tested.
test("CSV success preserves exact bytes, status and allowlisted download headers", async () => {
  const h = harness({
    backend: new Response(CSV, { status: 206, headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="audit-export.csv"',
      "cache-control": "public, max-age=3600",
      pragma: "cache",
      "x-content-type-options": "unsafe",
      "set-cookie": "synthetic-upstream=must-not-forward",
      "x-upstream-private": "must-not-forward",
    } }),
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  assert.equal(response.status, 206);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), CSV);
  assert.deepEqual(Object.fromEntries(response.headers), {
    "cache-control": "private, no-store, max-age=0",
    "content-disposition": 'attachment; filename="audit-export.csv"',
    "content-type": "text/csv; charset=utf-8",
    pragma: "no-cache",
    "x-content-type-options": "nosniff",
  });
  assertOutbound(h, "synthetic-access");
  assert.deepEqual(h.events, ["read", "validate", "fetch", "bytes"]);
  assertCookieActions(h, response, []);
});

// Catches refreshing but forwarding stale access, or losing rotated cookies on success.
test("successful refresh forwards rotated bearer and writes rotated cookies on CSV success", async () => {
  const h = harness({
    cookies: { accessToken: "synthetic-expired", refreshToken: "synthetic-refresh" },
    validationFails: true, refreshTokens: ROTATED,
    backend: new Response(CSV),
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/octet-stream");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="carepoint-export.bin"');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), CSV);
  assertOutbound(h, "synthetic-rotated-access");
  assert.deepEqual(h.events, ["read", "validate", "refresh", "fetch", "bytes", "write"]);
  assertCookieActions(h, response, ["write"]);
});

// Catches malformed upstream payload exposure or incorrect write/clear ordering.
test("rotated access then upstream 401 with malformed JSON uses generic message and writes before clearing", async () => {
  const h = harness({
    cookies: { accessToken: "synthetic-expired", refreshToken: "synthetic-refresh" },
    validationFails: true, refreshTokens: ROTATED,
    backend: new Response("{synthetic malformed private detail", { status: 401 }),
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  await assertJson(response, 401, "CarePoint API request failed.");
  assertOutbound(h, "synthetic-rotated-access");
  assert.deepEqual(h.events, ["read", "validate", "refresh", "fetch", "text", "write", "clear", "noStore"]);
  assertCookieActions(h, response, ["write", "clear"]);
});

// Catches partial download exposure, unsafe status, or lost rotation on bounded-read failure.
test("bounded byte-reader rejection returns safe 502 without partial bytes and preserves rotation", async () => {
  const h = harness({
    cookies: { accessToken: "synthetic-expired", refreshToken: "synthetic-refresh" },
    validationFails: true, refreshTokens: ROTATED, byteReaderFails: true,
  });
  const response = await h.forwardAdminBinary(h.request, DOWNLOAD);
  await assertJson(response, 502, "Invalid or oversized CarePoint API response.");
  assertOutbound(h, "synthetic-rotated-access");
  assert.deepEqual(h.events, ["read", "validate", "refresh", "fetch", "bytes", "write", "noStore"]);
  assertCookieActions(h, response, ["write"]);
});
