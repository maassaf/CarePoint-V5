import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../services/api/src/modules/observation/observation.service.ts", import.meta.url), "utf8");

function methodBetween(text, name, next) {
  const start = text.indexOf(`  async ${name}(`);
  const end = text.indexOf(`  async ${next}(`, start);
  assert.ok(start >= 0 && end > start, `${name} method boundary must exist`);
  return text.slice(start, end);
}

function assertSerializableUnitMutation(text) {
  const body = methodBetween(text, "setUnitActive", "createConversion");
  assert.match(body, /if \(typeof active !== "boolean"\)/, "unit service must reject invalid active before DB lookup");
  assert.match(body, /this\.prisma\.\$transaction\(async \(tx\) => \{/,
    "unit deactivation read and write must share one transaction");
  assert.match(body, /tx\.measurementUnit\.findUnique\(/);
  assert.match(body, /tx\.observationTypeVersion\.findMany\(/);
  assert.match(body, /tx\.measurementUnit\.update\(/);
  assert.match(body, /isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/,
    "unit mutation must serialize against version activation");
  assert.doesNotMatch(body, /this\.prisma\.(?:measurementUnit|observationTypeVersion)\.(?:findUnique|findMany|update)\(/,
    "do not let unit reads or writes escape the serializable transaction");
  const activation = methodBetween(text, "activateMetricVersion", "patientCatalog");
  assert.match(activation, /this\.prisma\.\$transaction\(async \(tx\) => \{/);
  assert.match(activation, /tx\.measurementUnit\.findMany\(/);
  assert.match(activation, /isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
}

test("ADM-NEG-06 unit deactivation and metric version activation use serializable transactions", () => {
  assertSerializableUnitMutation(source);
});

for (const [name, from, to] of [
  ["lost serializable isolation", "isolationLevel: Prisma.TransactionIsolationLevel.Serializable", "isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted"],
  ["status read escapes transaction", "tx.observationTypeVersion.findMany", "this.prisma.observationTypeVersion.findMany"],
  ["unit update escapes transaction", "tx.measurementUnit.update", "this.prisma.measurementUnit.update"],
  ["unit read escapes transaction", "tx.measurementUnit.findUnique", "this.prisma.measurementUnit.findUnique"],
  ["status boolean validation removed", 'if (typeof active !== "boolean")', 'if (false)'],
]) {
  test(`reject unsafe mutation: ${name}`, () => {
    const body = methodBetween(source, "setUnitActive", "createConversion");
    assert.ok(body.includes(from), `mutation fixture must exist: ${name}`);
    const mutated = source.replace(body, body.replace(from, to));
    assert.notEqual(mutated, source);
    assert.throws(() => assertSerializableUnitMutation(mutated));
  });
}

// Execute the actual TypeScript method under deterministic transactional
// Prisma mocks. This checks behavior without claiming real PostgreSQL UAT.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");

class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const Prisma = { TransactionIsolationLevel: { Serializable: "Serializable" } };

function actualUnitService(prisma) {
  const sourceMethod = methodBetween(source, "setUnitActive", "createConversion");
  const script = ts.transpileModule(
    "class UnitService { constructor(prisma) { this.prisma = prisma; }\n" + sourceMethod + "\n}\nmodule.exports = UnitService;",
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true },
  );
  const errors = (script.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  assert.deepEqual(errors, [], "actual TS service must transpile");
  const module = { exports: null };
  const compile = new Function("module", "BadRequestException", "ConflictException", "NotFoundException", "normalizeUnitCode", "Prisma", script.outputText);
  compile(module, BadRequestException, ConflictException, NotFoundException,
    (raw) => { if (typeof raw !== "string" || !/^[A-Z]+$/.test(raw)) throw new BadRequestException("invalid unit"); return raw; }, Prisma);
  return new module.exports(prisma);
}

function fixture({ unit = { code: "KG", active: true }, versions = [], collisions = 0, onCollision } = {}) {
  const state = { unit, versions, tx: 0, reads: 0, writes: 0, isolation: [], collisions };
  const prisma = {
    $transaction: async (action, options) => {
      state.tx += 1;
      state.isolation.push(options?.isolationLevel);
      const tx = {
        measurementUnit: {
          findUnique: async () => { state.reads += 1; return state.unit; },
          update: async ({ data }) => {
            state.writes += 1;
            if (state.collisions > 0) {
              state.collisions -= 1;
              onCollision?.(state);
              throw Object.assign(new Error("serialization conflict"), { code: "P2034" });
            }
            state.unit = { ...state.unit, ...data };
            return state.unit;
          },
        },
        observationTypeVersion: {
          findMany: async () => state.versions.filter((v) => v.status === "ACTIVE"),
        },
      };
      return action(tx);
    },
  };
  return { state, subject: actualUnitService(prisma) };
}

test("ADM-NEG-01/02 active canonical or allowed usage prevents deactivation without any write", async () => {
  for (const version of [
    { status: "ACTIVE", canonicalUnitCode: "KG", allowedUnitCodes: ["LB"] },
    { status: "ACTIVE", canonicalUnitCode: "LB", allowedUnitCodes: ["KG"] },
  ]) {
    const { subject, state } = fixture({ versions: [version] });
    await assert.rejects(subject.setUnitActive({}, "KG", false), ConflictException);
    assert.equal(state.writes, 0);
    assert.equal(state.unit.active, true);
    assert.deepEqual(state.isolation, ["Serializable"]);
  }
});

test("ADM-NEG-04 inactive versions do not block the valid deactivation", async () => {
  const { subject, state } = fixture({ versions: [
    { status: "DRAFT", canonicalUnitCode: "KG", allowedUnitCodes: ["KG"] },
  ] });
  assert.equal((await subject.setUnitActive({}, "KG", false)).active, false);
  assert.equal(state.writes, 1);
  assert.deepEqual(state.isolation, ["Serializable"]);
});

test("ADM-NEG-08 reactivation uses the same serializable transaction", async () => {
  const { subject, state } = fixture({ unit: { code: "KG", active: false } });
  assert.equal((await subject.setUnitActive({}, "KG", true)).active, true);
  assert.equal(state.writes, 1);
  assert.deepEqual(state.isolation, ["Serializable"]);
});

test("ADM-NEG-09/10 nonexistent unit and invalid booleans deny without writes", async () => {
  for (const value of [null, "false", 0, 1, {}, undefined]) {
    const { subject, state } = fixture();
    await assert.rejects(subject.setUnitActive({}, "KG", value), BadRequestException);
    assert.equal(state.tx, 0);
  }
  const { subject, state } = fixture({ unit: null });
  await assert.rejects(subject.setUnitActive({}, "KG", false), NotFoundException);
  assert.equal(state.writes, 0);
});

test("ADM-NEG-06 retry observes newly activated version and rejects invalid deactivation", async () => {
  const { subject, state } = fixture({ collisions: 1, onCollision: (s) => {
    s.versions.push({ status: "ACTIVE", canonicalUnitCode: "KG", allowedUnitCodes: ["KG"] });
  } });
  await assert.rejects(subject.setUnitActive({}, "KG", false), ConflictException);
  assert.equal(state.unit.active, true);
  assert.equal(state.writes, 1);
  assert.deepEqual(state.isolation, ["Serializable", "Serializable"]);
});

test("ADM-NEG-06 exhausted serialization retries never publish a false success", async () => {
  const { subject, state } = fixture({ collisions: 3 });
  await assert.rejects(subject.setUnitActive({}, "KG", false), ConflictException);
  assert.equal(state.tx, 3);
  assert.equal(state.writes, 3);
  assert.equal(state.unit.active, true);
});

const ciWorkflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8");
test("CI mandates opt-in disposable PostgreSQL serializability test before rich fixture reset", () => {
  const safety = "CAREPOINT_V4_ADM02_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ADM02_ONLY";
  const command = "run: node services/api/scripts/v4-observation-unit-serializable-postgres.test.mjs";
  assert.ok(ciWorkflow.includes(safety));
  assert.ok(ciWorkflow.includes(command));
  const lower = ciWorkflow.indexOf("Verify isolated PostgreSQL serializable transaction invariants");
  const current = ciWorkflow.indexOf(command);
  const reset = ciWorkflow.indexOf("Execute guarded rich synthetic reset against PostgreSQL 16");
  assert.ok(lower >= 0 && current > lower && reset > current, "new gate must be ordered before rich data reset");
});
