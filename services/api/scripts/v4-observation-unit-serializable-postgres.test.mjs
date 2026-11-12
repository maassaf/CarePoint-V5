// A disposable, opt-in real PostgreSQL concurrency probe for ADM-NEG-06.
// Invokes unmodified production TS method bodies using transpilation and
// genuine Prisma interactive serializable transactions; no HTTP/UAT claims.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const { PrismaClient, Prisma } = require("@prisma/client");

const url = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
const isolatedLocal = ["127.0.0.1", "localhost"].includes(url.hostname) &&
  url.pathname === "/cpv4_adm02_synthetic" && url.username === "cpv4_adm02" &&
  Boolean(url.port) && url.port !== "5432";
const isolatedCi = process.env.CI === "true" &&
  process.env.CAREPOINT_RICH_TEST_DATA_CONFIRM === "RESET_AND_CREATE_RICH_SYNTHETIC_DATA" &&
  ["postgres", "127.0.0.1", "localhost"].includes(url.hostname) &&
  url.pathname === "/carepoint_v4_ci_test" && url.username === "carepoint_v4_ci" &&
  url.port === "5432";
if (process.env.CAREPOINT_V4_ADM02_PG_CONFIRM !== "DISPOSABLE_SYNTHETIC_ADM02_ONLY" ||
    !(isolatedLocal || isolatedCi)) {
  throw new Error("ADM-NEG-06 requires a confirmed disposable synthetic PostgreSQL database");
}

const source = readFileSync(new URL("../src/modules/observation/observation.service.ts", import.meta.url), "utf8");
function section(name, next) {
  const a = source.indexOf(`  async ${name}(`);
  const b = source.indexOf(`  async ${next}(`, a);
  assert.ok(a >= 0 && b > a);
  return source.slice(a, b);
}
class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const methods = section("setUnitActive", "createConversion") + section("activateMetricVersion", "patientCatalog");
const transpilation = ts.transpileModule(
  "class Service { constructor(prisma) { this.prisma = prisma; this.audit = {writeClinicalInTransaction: async () => {}}; } positiveInteger(x){ return x; }\n" + methods + "\n};module.exports=Service;",
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true },
);
assert.equal((transpilation.diagnostics ?? []).filter((x) => x.category === ts.DiagnosticCategory.Error).length, 0);
const moduleShim = { exports: null };
new Function("module", "Prisma", "BadRequestException", "ConflictException", "NotFoundException", "normalizeUnitCode", transpilation.outputText)(
  moduleShim, Prisma, BadRequestException, ConflictException, NotFoundException,
  (code) => { if (typeof code !== "string" || !/^[A-Z0-9_]+$/.test(code)) throw new BadRequestException("invalid unit"); return code; },
);
const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
const subject = new moduleShim.exports(prisma);
const principal = { accountId: "synthetic-adm02-test-only" };
let checked = 0;

async function caseRun(i, simultaneous) {
  const unitCode = `ADM02_S_${i}`;
  const metricCode = `ADM02_METRIC_${i}`;
  const unit = await prisma.measurementUnit.create({
    data: { code: unitCode, dimension: "mass", labels: { en: "Synthetic mass" } },
  });
  const metric = await prisma.observationType.create({
    data: { code: metricCode, category: "synthetic", labels: { en: "Synthetic metric" } },
  });
  await prisma.observationTypeVersion.create({
    data: { observationTypeId: metric.id, version: 1, status: "DRAFT",
      canonicalUnitCode: unit.code, allowedUnitCodes: [unit.code] },
  });
  try {
    const deactivation = () => subject.setUnitActive(principal, unit.code, false);
    const activation = () => subject.activateMetricVersion(principal, metric.id, 1);
    if (simultaneous) {
      const outcomes = await Promise.allSettled([deactivation(), activation()]);
      assert.ok(outcomes.some((r) => r.status === "fulfilled"),
        "at least one correctly serialized operation should commit");
    } else if (i % 2 === 0) {
      await activation();
      await assert.rejects(deactivation(), ConflictException);
    } else {
      await deactivation();
      await assert.rejects(activation(), ConflictException);
    }
    const [savedUnit, savedVersion] = await Promise.all([
      prisma.measurementUnit.findUniqueOrThrow({ where: { code: unit.code } }),
      prisma.observationTypeVersion.findUniqueOrThrow({
        where: { observationTypeId_version: { observationTypeId: metric.id, version: 1 } },
      }),
    ]);
    assert.ok(savedUnit.active || savedVersion.status !== "ACTIVE",
      "ADM-NEG-06 invariant violated: ACTIVE metric version points to an inactive unit");
    checked += 1;
  } finally {
    await prisma.observationType.delete({ where: { id: metric.id } });
    await prisma.measurementUnit.delete({ where: { code: unit.code } });
  }
}
try {
  for (let i = 0; i < 12; i += 1) await caseRun(i, i >= 2);
  const remaining = await prisma.measurementUnit.count({ where: { code: { startsWith: "ADM02_S_" } } });
  assert.equal(remaining, 0, "synthetic unit cleanup must be complete");
  console.log(`ADM02_REAL_POSTGRES_SYNTHETIC_PASS cases=${checked} source=actual-transpiled-TS exactHTTP=false clinicalUAT=false`);
} finally {
  await prisma.$disconnect();
}
