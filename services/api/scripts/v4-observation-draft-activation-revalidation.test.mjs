import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = readFileSync(new URL("../src/modules/observation/observation.service.ts", import.meta.url), "utf8");
const engine = readFileSync(new URL("../src/modules/observation/observation.engine.ts", import.meta.url), "utf8");
function bounded(text, start, end) {
  assert.equal(text.split(start).length, 2, "unique method start");
  const parts = text.split(start)[1].split(end);
  assert.equal(parts.length, 2, "unique method end");
  return parts[0].replace(/\n  }\s*$/, "");
}
class ConflictException extends Error {}
class NotFoundException extends Error {}
class BadRequestException extends Error {}
const body = bounded(source, "  async activateMetricVersion(principal: AuthPrincipal, metricId: string, version: number) {", "\n  async patientCatalog(").replaceAll(" as string[]", "");
const normalize = bounded(engine, "export function normalizeUnitCode(value: unknown): string {", "\nexport function normalizeMetricCode(").replace(/\n}\s*$/, "");
const activate = vm.runInNewContext("(function(){ function normalizeUnitCode(value) {" + normalize + "\n} return async function(principal, metricId, version) {" + body + "\n}; })()", {
  ConflictException, NotFoundException, BadRequestException,
  Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } },
}, { timeout: 1000 });
const plain = value => JSON.parse(JSON.stringify(value));
function fixture(options = {}) {
  const target = { id: "draft-2", observationTypeId: "metric-1", version: 2, status: "DRAFT",
    canonicalUnitCode: "KG", allowedUnitCodes: ["KG", "LB"], ...options.target };
  const units = options.units ?? [{ code: "KG", dimension: "MASS", active: true }, { code: "LB", dimension: "MASS", active: true }];
  const events = [], writes = [];
  const tx = {
    observationTypeVersion: {
      async findUnique(q) { assert.deepEqual(plain(q), { where: { observationTypeId_version: { observationTypeId: "metric-1", version: 2 } } }); events.push("target"); return options.missing ? null : target; },
      async updateMany(q) { events.push("retire"); writes.push(["retire", plain(q)]); return { count: 1 }; },
      async update(q) { events.push("activate"); writes.push(["activate", plain(q)]); return { ...target, ...q.data }; },
    },
    observationType: { async findUnique(q) { assert.equal(q.where.id, "metric-1"); events.push("parent"); return options.parent === undefined ? { id: "metric-1", active: true } : options.parent; } },
    measurementUnit: { async findMany(q) {
      events.push("units");
      assert.deepEqual(plain(q.where), { code: { in: target.allowedUnitCodes }, active: true });
      return units.filter(u => q.where.code.in.includes(u.code) && u.active);
    } },
  };
  const ctx = {
    positiveInteger(value) { if (!Number.isInteger(value) || value < 1) throw new BadRequestException(); return value; },
    prisma: { async $transaction(fn, config) { assert.deepEqual(plain(config), { isolationLevel: "Serializable" }); return fn(tx); } },
    audit: { async writeClinicalInTransaction(client, q) { assert.equal(client, tx); events.push("audit"); writes.push(["audit", plain(q)]); } },
  };
  return { target, events, writes, run: (version = 2) => activate.call(ctx, { accountId: "admin-1" }, "metric-1", version) };
}
// Removing publication-time eligibility checks must fail these cases. Database
// doubles isolate external I/O; the actual production activation body executes.
const invalid = [
  ["inactive canonical", { units: [{ code: "KG", dimension: "MASS", active: false }, { code: "LB", dimension: "MASS", active: true }] }],
  ["inactive allowed", { units: [{ code: "KG", dimension: "MASS", active: true }, { code: "LB", dimension: "MASS", active: false }] }],
  ["missing unit", { units: [{ code: "KG", dimension: "MASS", active: true }] }],
  ["inactive parent", { parent: { id: "metric-1", active: false } }],
  ["missing parent", { parent: null }],
  ["dimension diverged", { units: [{ code: "KG", dimension: "MASS", active: true }, { code: "LB", dimension: "LENGTH", active: true }] }],
  ...[null, {}, "KG", [], ["LB"], ["KG", null], ["KG", 1], ["KG", "!"], ["KG", " lb "], ["KG", "KG"], Array(21).fill("KG")]
    .map(allowedUnitCodes => ["malformed persisted allowed " + JSON.stringify(allowedUnitCodes), { target: { allowedUnitCodes } }]),
  ...[null, 1, "!", " kg "].map(canonicalUnitCode => ["malformed canonical", { target: { canonicalUnitCode } }]),
];
let failures = 0;
for (const [label, opts] of invalid) {
  const f = fixture(opts);
  try {
    await assert.rejects(f.run(), ConflictException, label);
    assert.deepEqual(f.writes, [], label + ": no retirement, activation or audit");
    assert.equal(f.target.status, "DRAFT");
  } catch (err) { failures++; console.error("FAIL " + label + ": " + err.message); }
}
// Distinct valid codes isolate the maximum-size guard from duplicate rejection.
const twentyOneCodes = Array.from({ length: 21 }, (_, i) => "U" + i);
const boundaryUnits = twentyOneCodes.map(code => ({ code, dimension: "MASS", active: true }));
const oversized = fixture({
  target: { canonicalUnitCode: "U0", allowedUnitCodes: twentyOneCodes },
  units: boundaryUnits,
});
await assert.rejects(oversized.run(), ConflictException, "21 unique valid stored codes exceed the publication limit");
assert.deepEqual(oversized.writes, []);
assert.equal(oversized.target.status, "DRAFT");
const maximum = fixture({
  target: { canonicalUnitCode: "U0", allowedUnitCodes: twentyOneCodes.slice(0, 20) },
  units: boundaryUnits.slice(0, 20),
});
assert.equal((await maximum.run()).status, "ACTIVE");
assert.deepEqual(maximum.events, ["target", "parent", "units", "retire", "activate", "audit"]);

// Retry the same draft after an administrator reactivates the allowed unit.
// This catches stale eligibility caching across separate activation attempts.
const restoredUnits = [
  { code: "KG", dimension: "MASS", active: true },
  { code: "LB", dimension: "MASS", active: false },
];
const restored = fixture({ units: restoredUnits });
await assert.rejects(restored.run(), ConflictException);
assert.deepEqual(restored.writes, []);
assert.equal(restored.target.status, "DRAFT");
restoredUnits[1].active = true;
const retryStart = restored.events.length;
assert.equal((await restored.run()).status, "ACTIVE");
assert.deepEqual(restored.events.slice(retryStart), ["target", "parent", "units", "retire", "activate", "audit"]);
assert.deepEqual(restored.writes.map(([kind]) => kind), ["retire", "activate", "audit"]);
const valid = fixture();
const active = await valid.run();
assert.equal(active.status, "ACTIVE");
assert.deepEqual(valid.events, ["target", "parent", "units", "retire", "activate", "audit"]);
assert.deepEqual(valid.writes[0][1].where, { observationTypeId: "metric-1", status: "ACTIVE" });
assert.equal(valid.writes[0][1].data.status, "RETIRED");
assert.equal(valid.writes[1][1].where.id, "draft-2");
assert.equal(valid.writes[1][1].data.retiredAt, null);
assert.equal(valid.writes[2][1].action, "OBSERVATION_TYPE_VERSION_ACTIVATED");
assert.equal(valid.writes[2][1].actorId, "admin-1");
const idempotent = fixture({ target: { status: "ACTIVE", allowedUnitCodes: null }, parent: null });
assert.equal(await idempotent.run(), idempotent.target);
assert.deepEqual(idempotent.events, ["target"]);
assert.deepEqual(idempotent.writes, []);
for (const opts of [{ missing: true }, { target: { status: "RETIRED" } }]) {
  const f = fixture(opts);
  await assert.rejects(f.run(), opts.missing ? NotFoundException : ConflictException);
  assert.deepEqual(f.events, ["target"]); assert.deepEqual(f.writes, []);
}
const badVersion = fixture();
await assert.rejects(badVersion.run(0), BadRequestException);
assert.deepEqual(badVersion.events, []);
assert.equal(failures, 0, failures + " publication eligibility regressions");
console.log("Draft activation sequential revalidation: bounded real-method tests passed; PostgreSQL concurrency NOT_RUN.");
