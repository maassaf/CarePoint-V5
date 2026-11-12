import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const routeSource = readFileSync(new URL("../app/api/clinical/auth/logout/route.ts", import.meta.url), "utf8");
const route = routeSource.slice(routeSource.indexOf("export async function POST("))
  .replace("export async function POST(request: NextRequest)", "async function POST(request)").trim();
assert.ok(route.startsWith("async function POST("), "extract actual clinical logout route");

const old = { accessToken: "synthetic-access", refreshToken: "synthetic-refresh", sessionId: "synthetic-session" };
function fixture({ cookies = old, trusted = true, revoke, refresh } = {}) {
  const events = [];
  const NextResponse = { json: (body, options = {}) => ({
    body, status: options.status ?? 200,
    cookies: { set: (...args) => events.push(["cookie", ...args]) },
    headers: { set: (...args) => events.push(["header", ...args]) }
  }) };
  const mocks = {
    NextResponse,
    isTrustedClinicalSameOrigin: () => trusted,
    readClinicalCookies: () => cookies,
    revokeCarePointClinicalSession: async (access, session) => {
      events.push(["revoke", access, session]);
      if (revoke) await revoke(access, session);
    },
    revokeCarePointClinicalSessionBestEffort: async (access, session) => {
      events.push(["bestEffort", access, session]);
      if (revoke) await revoke(access, session).catch(() => undefined);
    },
    refreshCarePointClinical: async (token) => {
      events.push(["refresh", token]);
      if (refresh) return refresh(token);
      return { tokens: { accessToken: "rotated-access", sessionId: "rotated-session" } };
    },
    clearClinicalCookies: (response) => { events.push(["clear"]); response.cookies.set("synthetic", "", { maxAge: 0 }); },
    noStoreClinical: (response) => { events.push(["noStore"]); return response; }
  };
  const POST = vm.runInNewContext("(" + route + ")", mocks);
  return { response: () => POST({}), events };
}
function done(response, events, confirmed) {
  assert.equal(response.status, confirmed ? 200 : 503);
  assert.equal(response.body.authenticated, false);
  assert.equal(response.body.serverRevocationConfirmed, confirmed);
  assert.ok(events.some(e => e[0] === "clear"), "clear local cookies");
  assert.ok(events.some(e => e[0] === "noStore"), "never cache logout");
}
test("reject cross-origin request without any revocation/cookie mutations", async () => {
  const f = fixture({ trusted: false });
  const r = await f.response();
  assert.equal(r.status, 403);
  assert.equal(f.events.length, 1); // noStore only
});
test("no session cookies: confirmed local logout, no backend call", async () => {
  const f = fixture({ cookies: { accessToken: null, sessionId: null, refreshToken: null } });
  done(await f.response(), f.events, true);
  assert.equal(f.events.filter(e => e[0] === "revoke" || e[0] === "refresh").length, 0);
});
test("valid access token revokes session before local cookie clear", async () => {
  const f = fixture();
  done(await f.response(), f.events, true);
  assert.equal(f.events[0][0], "revoke");
  assert.ok(f.events.some(e => e[0] === "revoke" && e[1] === old.accessToken));
  assert.equal(f.events.some(e => e[0] === "refresh"), false);
});
test("expired access token uses refresh and revokes rotated server session", async () => {
  const f = fixture({ revoke: async access => { if (access === old.accessToken) throw new Error("expired"); } });
  done(await f.response(), f.events, true);
  assert.deepEqual(f.events.filter(e => e[0] === "revoke").map(e => [e[1], e[2]]), [
    ["synthetic-access", "synthetic-session"], ["rotated-access", "rotated-session"]
  ]);
  assert.ok(f.events.some(e => e[0] === "refresh" && e[1] === old.refreshToken));
});
test("revocation failure after rotation is exposed, not falsely confirmed", async () => {
  const f = fixture({ revoke: async () => { throw new Error("backend down"); } });
  done(await f.response(), f.events, false);
  assert.match(f.events.map(e=>e[0]).join(","), /refresh/);
  assert.equal(typeof (await fixture({revoke: async()=>{throw new Error("down")}}).response()).body.message, "string");
});
test("refresh failure is exposed and local cookies are still cleared", async () => {
  const f = fixture({ revoke: async () => { throw new Error("expired"); }, refresh: async () => { throw new Error("refresh rejected"); } });
  done(await f.response(), f.events, false);
});
test("refresh-only cookie can still revoke rotated session", async () => {
  const f = fixture({ cookies: { accessToken: null, sessionId: null, refreshToken: "refresh-only" } });
  done(await f.response(), f.events, true);
  assert.ok(f.events.some(e => e[0] === "refresh"));
  assert.ok(f.events.some(e => e[0] === "revoke" && e[1] === "rotated-access"));
});
test("failed revocation without refresh is not a success", async () => {
  const f = fixture({ cookies: { accessToken: "expired", sessionId: "session", refreshToken: null }, revoke: async () => { throw Error("expired"); } });
  done(await f.response(), f.events, false);
});
test("browser forwards unconfirmed result to login, with visible four-locale warning", () => {
  const client = readFileSync(new URL("../components/ClinicalPatientWorkspace.tsx", import.meta.url), "utf8");
  const login = readFileSync(new URL("../components/ClinicalLoginPanel.tsx", import.meta.url), "utf8");
  assert.match(client, /logout=unconfirmed/);
  assert.match(client, /serverRevocationConfirmed/);
  assert.match(login, /URLSearchParams/);
  assert.match(login, /logoutUnconfirmed/);
  assert.match(login, /role="alert"/);
  for (const lang of ["en:", "es:", "fr:", "ar:"]) assert.ok(login.includes(lang));
});
