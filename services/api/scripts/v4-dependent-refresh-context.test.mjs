// RED-first extracted real TS methods running against synthetic transaction fixtures.
// This is NOT Nest/HTTP/Prisma/Postgres execution or patient clinical UAT.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const auth = readFileSync(new URL("../src/security/persistent-auth.service.ts", import.meta.url), "utf8");
const dependents = readFileSync(new URL("../src/modules/dependents/dependents.service.ts", import.meta.url), "utf8");
const authority = readFileSync(new URL("../src/modules/dependents/dependent-authority.engine.ts", import.meta.url), "utf8");
function between(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "missing production method boundary: " + start);
  return text.slice(a, b).trim();
}
const refreshMethod = between(auth, "  async refresh(refreshToken:", "\n  async validateAccessToken(");
const currentMethod = between(dependents, "  async current(principal:", "\n  async switch(");
const authorityMethod = authority.match(/export function authorityIsEffective\([\s\S]*?^\}/m)?.[0];
assert.ok(authorityMethod, "real effective-authority predicate required");
function compile(code, context) {
  const out = ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true,
  });
  const errors = (out.diagnostics ?? []).filter((x) => x.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, errors.map((x) => ts.flattenDiagnosticMessageText(x.messageText, " ")).join("\n"));
  return vm.runInNewContext(out.outputText + "\nexports;", { exports: {}, Date, Math, String, Number, ...context });
}
const realAuthority = compile(authorityMethod, {}).authorityIsEffective;
const now = new Date();
const future = new Date(now.getTime() + 1000 * 60 * 60);
const past = new Date(now.getTime() - 1000 * 60 * 60);
function context(mode = "DEPENDENT", overrides = {}) {
  return {
    sessionId: "old-session",
    guardianAccountId: "guardian-A",
    patientId: "dependent-D",
    relationId: "relation-A-D",
    mode, selectedAt: new Date(now.getTime() - 1000),
    expiresAt: future,
    ...overrides,
  };
}
function relation(overrides = {}) {
  return {
    id: "relation-A-D",
    guardianAccountId: "guardian-A",
    dependentPatientId: "dependent-D",
    status: "VERIFIED", validFrom: past, validUntil: future, revokedAt: null,
    ...overrides,
  };
}
class ForbiddenException extends Error {}
class UnauthorizedException extends Error {}
function harness({ selected = context(), authorityRow = relation(), role = "PATIENT", patientExists = true, contextCreateFails = false } = {}) {
  const initialSession = {
    id: "old-session", userId: "guardian-A", user: { role, status: "ACTIVE" },
    revokedAt: null, refreshExpiresAt: future, refreshTokenHash: "synthetic-refresh-hash",
    replacedBySessionId: null,
  };
  let saved = { session: initialSession, context: selected, newSessions: [], migrated: [], audits: [] };
  const prisma = {
    authSession: { findUnique: async () => saved.session },
    $transaction: async (callback) => {
      const draft = {
        session: { ...saved.session }, context: saved.context,
        newSessions: [...saved.newSessions], migrated: [...saved.migrated], audits: [...saved.audits],
      };
      const tx = {
        authSession: {
          updateMany: async ({ where, data }) => {
            if (draft.session.revokedAt || where.id !== draft.session.id ||
                where.refreshTokenHash !== draft.session.refreshTokenHash) return { count: 0 };
            draft.session.revokedAt = data.revokedAt;
            draft.session.replacedBySessionId = data.replacedBySessionId;
            return { count: 1 };
          },
          create: async ({ data }) => draft.newSessions.push(data),
        },
        patientContextSession: {
          findUnique: async ({ where }) => draft.context && draft.context.sessionId === where.sessionId ? draft.context : null,
          create: async ({ data }) => {
            if (contextCreateFails) throw new Error("synthetic context insert failed");
            draft.migrated.push(data);
          },
        },
        dependentRelation: { findUnique: async ({ where }) => authorityRow?.id === where.id ? authorityRow : null },
        patientProfile: { findUnique: async () => patientExists ? { id: "dependent-D" } : null },
      };
      const result = await callback(tx); // only commit if callback does not throw
      saved = draft;
      return result;
    },
  };
  const audit = { write: async (item) => { saved.audits.push(item); } };
  const script = `class Harness {
    constructor(prisma, audit) { this.prisma = prisma; this.audit = audit; }
    async assertSessionMfaPolicy() {}
    newSession() { return { data: { id: "new-session", userId: "guardian-A" },
      tokens: { sessionId: "new-session", accessToken: "synthetic-access-new",
        refreshToken: "synthetic-refresh-new" } }; }
    ${refreshMethod}
  }
  exports.Harness = Harness;`;
  const { Harness } = compile(script, {
    tokenHash: () => "synthetic-refresh-hash",
    isMfaAssuredSessionId: () => false,
    authorityIsEffective: realAuthority,
    UnauthorizedException, ForbiddenException,
  });
  return { service: new Harness(prisma, audit), state: () => saved };
}
test("B1 token refresh clears dependent authority and persists a denial tombstone", async () => {
  const f = harness();
  const tokens = await f.service.refresh("synthetic-refresh");
  assert.equal(tokens.sessionId, "new-session");
  assert.equal(f.state().migrated.length, 1, "dependent rotation must record a denial guard");
  const moved = f.state().migrated[0];
  assert.equal(moved.sessionId, "new-session");
  assert.equal(moved.patientId, "dependent-D");
  assert.equal(moved.mode, "DEPENDENT_REVOKED");
  assert.equal(moved.relationId, null, "dependent authority must never migrate to S2");
  assert.equal(moved.guardianAccountId, "guardian-A");
  assert.notEqual(moved.selectedAt.toISOString(), context().selectedAt.toISOString());
});

for (const [name, selected, valid] of [
  ["authority revoked", context(), relation({ status: "REVOKED", revokedAt: now })],
  ["authority expired", context(), relation({ validUntil: past })],
  ["context expired", context("DEPENDENT", { expiresAt: past }), relation()],
  ["previous revocation tombstone", context("DEPENDENT_REVOKED"), relation()],
]) {
  test("B1 refresh remains possible but requires deliberate re-selection when " + name, async () => {
    const f = harness({ selected, authorityRow: valid });
    await f.service.refresh("synthetic-refresh");
    assert.equal(f.state().newSessions.length, 1);
    assert.equal(f.state().migrated.length, 1);
    assert.equal(f.state().migrated[0].mode, "DEPENDENT_REVOKED");
    assert.equal(f.state().migrated[0].relationId, null);
  });
}

test("B1 refuses a selected context belonging to another guardian without rotation", async () => {
  const f = harness({ selected: context("DEPENDENT", { guardianAccountId: "other-guardian" }) });
  await assert.rejects(f.service.refresh("synthetic-refresh"), ForbiddenException);
  assert.equal(f.state().newSessions.length, 0);
  assert.equal(f.state().session.revokedAt, null);
  assert.equal(f.state().migrated.length, 0);
});
test("replay of old refresh cannot rotate a second time", async () => {
  const f = harness();
  await f.service.refresh("synthetic-refresh");
  await assert.rejects(f.service.refresh("synthetic-refresh"), UnauthorizedException);
  assert.equal(f.state().newSessions.length, 1);
  assert.equal(f.state().migrated.length, 1);
});
test("SELF or no selected context keeps ordinary patient refresh functional", async () => {
  for (const selected of [null, context("SELF", { patientId: "self-A", relationId: null })]) {
    const f = harness({ selected });
    await f.service.refresh("synthetic-refresh");
    assert.equal(f.state().newSessions.length, 1);
    assert.equal(f.state().migrated.length, 0);
  }
});
test("non-patient auth refresh never touches dependent session selection", async () => {
  const f = harness({ role: "DOCTOR" });
  await f.service.refresh("synthetic-refresh");
  assert.equal(f.state().migrated.length, 0);
});
test("invalid dependent selection in current() must reject, not silently reset to SELF", async () => {
  const script = `class Harness {
    constructor(prisma) { this.prisma = prisma; this.resetCount=0; }
    requirePatient() {}
    async selfPatient() { return { id: "self-A", firstName: "Self", lastName: "Patient" }; }
    selfProjection(id) { return { mode: "SELF", patientId: id }; }
    async resetToSelf() { this.resetCount++; return { mode: "SELF", patientId: "self-A" }; }
    scopes(x) { return x; }
    ${currentMethod}
  } exports.Harness=Harness;`;
  const { Harness } = compile(script, { authorityIsEffective: realAuthority, ForbiddenException });
  for (const selected of [context("DEPENDENT_REVOKED"), context("DEPENDENT", { expiresAt: past })]) {
    const prisma = {
      patientContextSession: { findUnique: async () => selected, deleteMany: async () => { throw Error("must not reset"); } },
      dependentRelation: { findUnique: async () => relation() },
      patientProfile: { findUnique: async () => ({ id: "dependent-D", firstName: "D", lastName: "Patient" }) },
    };
    const f = new Harness(prisma);
    await assert.rejects(f.current({ accountId: "guardian-A", role: "PATIENT", sessionId: "old-session" }), ForbiddenException);
    assert.equal(f.resetCount, 0);
  }
});
test("three governance invalidation transactions retain context tombstones rather than delete", () => {
  assert.equal((dependents.match(/patientContextSession\.updateMany\(\{ where: \{ relationId: id \}, data: \{ mode: "DEPENDENT_REVOKED" \} \}\)/g) ?? []).length, 3);
  assert.doesNotMatch(dependents, /patientContextSession\.deleteMany\(\{ where: \{ relationId: id \} \}\)/);
});


test("failed dependent context insert aborts rotation and preserves the old session", async () => {
  const f = harness({ contextCreateFails: true });
  await assert.rejects(f.service.refresh("synthetic-refresh"), /context insert failed/);
  assert.equal(f.state().session.revokedAt, null);
  assert.equal(f.state().newSessions.length, 0);
  assert.equal(f.state().migrated.length, 0);
});

test("current patient-context lookup rejects missing or revoked authority without SELF fallback", async () => {
  const script = `class ContextHarness {
    constructor(prisma) { this.prisma=prisma; this.resetCount=0; }
    requirePatient() {}
    async selfPatient() { return { id: "self-A", firstName: "Self", lastName: "Patient" }; }
    selfProjection(id) { return { mode: "SELF", patientId: id }; }
    async resetToSelf() { this.resetCount++; return { mode: "SELF", patientId: "self-A" }; }
    scopes(x) { return x; }
    ${currentMethod}
  } exports.ContextHarness=ContextHarness;`;
  const { ContextHarness } = compile(script, { authorityIsEffective: realAuthority, ForbiddenException });
  for (const target of [null, relation({ status: "REVOKED", revokedAt: now }), relation({ guardianAccountId: "other-guardian" })]) {
    const db = {
      patientContextSession: { findUnique: async () => context(), deleteMany: async () => { throw Error("unexpected reset"); } },
      dependentRelation: { findUnique: async () => target },
      patientProfile: { findUnique: async () => ({ id: "dependent-D", firstName: "D", lastName: "Patient" }) },
    };
    const service = new ContextHarness(db);
    await assert.rejects(service.current({ accountId: "guardian-A", sessionId: "old-session", role: "PATIENT" }), ForbiddenException);
    assert.equal(service.resetCount, 0);
  }
});
