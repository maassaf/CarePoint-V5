import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const script = readFileSync(new URL("../services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs", import.meta.url), "utf8");
const expected = [
  "name: Verify isolated PostgreSQL serializable transaction invariants",
  "        env:",
  '          CAREPOINT_V4_ISOLATED_PG_CONCURRENCY: "1"',
  "        run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs",
].join("\n");
const adm02Expected = [
  "name: Verify ADM-NEG-06 unit and version serializable race on PostgreSQL",
  "        env:",
  '          CI: "true"',
  "          CAREPOINT_V4_ADM02_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ADM02_ONLY",
  "        run: node services/api/scripts/v4-observation-unit-serializable-postgres.test.mjs",
].join("\n");
const dimensionExpected = [
  "name: Verify clinical unit dimension integrity on PostgreSQL",
  "        env:",
  '          CI: "true"',
  "          CAREPOINT_V4_UNIT_DIMENSION_TEST: DISPOSABLE_SYNTHETIC_ONLY",
  "        run: node services/api/scripts/v4-unit-dimension-integrity-postgres.test.mjs",
].join("\n");
const metricVersionExpected = [
  "name: Verify concurrent clinical draft version allocation on PostgreSQL",
  "        env:",
  '          CI: "true"',
  "          CAREPOINT_V4_METRIC_VERSION_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ONLY",
  "        run: node services/api/scripts/v4-metric-version-serializable-postgres.test.mjs",
].join("\n");
const metricCodeExpected = [
  "name: Verify concurrent clinical metric code rename on PostgreSQL",
  "        env:",
  '          CI: "true"',
  "          CAREPOINT_V4_METRIC_CODE_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ONLY",
  "        run: node services/api/scripts/v4-observation-metric-code-serializable-postgres.test.mjs",
].join("\n");
function verify(jobYaml) {
  const job=jobYaml.match(/^  rich-data-runtime:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(job, "rich-data-runtime service is required");
  assert.match(job,/image: postgres:16-alpine/);
  assert.match(job,/POSTGRES_DB: carepoint_v4_ci_test/);
  assert.match(job,/DATABASE_URL:/);
  assert.doesNotMatch(job,/^    (?:if|continue-on-error):/m);
  const steps=job.split(/^      - /m).slice(1);
  const indices=steps.flatMap((v,i)=>v.startsWith("name: Verify isolated PostgreSQL serializable transaction invariants\n")?[i]:[]);
  assert.equal(indices.length,1,"PostgreSQL negative gate must exist exactly once");
  const position=indices[0];
  assert.equal(steps[position].trim(),expected);
  assert.match(steps[position-1]||"",/^name: Apply full Prisma migration history\n/);
  assert.equal(steps[position+1]?.trim(),adm02Expected,
    "ADM-NEG-06 PostgreSQL test must immediately follow the existing serializable probe");
  assert.equal(steps[position+2]?.trim(),dimensionExpected,
    "Unit dimension PostgreSQL test must follow ADM-NEG-06 on the same disposable service");
  assert.equal(steps[position+3]?.trim(),metricVersionExpected,
    "Clinical draft allocation PostgreSQL test must follow dimension integrity");
  assert.equal(steps[position+4]?.trim(),metricCodeExpected,
    "Clinical metric code PostgreSQL test must follow concurrent draft allocation");
  assert.match(steps[position+5]||"",/^name: Execute guarded rich synthetic reset against PostgreSQL 16\n/);
}
test("real PostgreSQL synthetic invariants require mandatory CI stage after migrations before fixtures",()=>verify(workflow));
for(const [name,mutate] of [
 ["missing",(w)=>w.replace("      - "+expected+"\n","")],
 ["ignored",(w)=>w.replace(expected,expected+"\n        continue-on-error: true")],
 ["disabled",(w)=>w.replace(expected,expected+"\n        if: false")],
 ["wrong command",(w)=>w.replace("run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs","run: echo bypass")],
 ["or true",(w)=>w.replace("run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs","run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs || true")],
 ["no opt in",(w)=>w.replace('CAREPOINT_V4_ISOLATED_PG_CONCURRENCY: "1"','CAREPOINT_V4_ISOLATED_PG_CONCURRENCY: "0"')],
 ["wrong order",(w)=>w.replace("      - "+metricCodeExpected+"\n      - name: Execute guarded rich synthetic reset against PostgreSQL 16","      - name: Execute guarded rich synthetic reset against PostgreSQL 16\n      - "+metricCodeExpected)],
 ["duplicate",(w)=>w.replace("      - "+expected,"      - "+expected+"\n      - "+expected)],
 ["no PostgreSQL service",(w)=>w.replace("image: postgres:16-alpine","image: unsupported:latest")],
]) {
 test("reject "+name+" PostgreSQL CI bypass",()=>{
   verify(workflow);
   const updated=mutate(workflow);
   assert.notEqual(updated,workflow);
   assert.throws(()=>verify(updated));
 });
}
test("synthetic DB target guard precedes PrismaClient constructor",()=>{
 assert.match(script,/CAREPOINT_V4_ISOLATED_PG_CONCURRENCY !== "1"/);
 assert.match(script,/url\.username==="carepoint_v4_ci"/);
 assert.match(script,/url\.pathname==="\/carepoint_v4_ci_test"/);
 assert.match(script,/url\.hostname==="127\.0\.0\.1"/);
 assert.match(script,/url\.hostname==="postgres"/);
 assert.match(script,/assertEphemeralCiDatabase\(\);[\s\S]*new PrismaClient/);
 assert.match(script,/DROP SCHEMA IF EXISTS/);
 assert.match(script,/Prisma\.TransactionIsolationLevel\.Serializable/);
});

for (const [name, mutate] of [
  ["missing ADM-NEG-06 PostgreSQL gate", w => w.replace("      - " + adm02Expected + "\n", "")],
  ["ignored ADM-NEG-06 gate", w => w.replace(adm02Expected, adm02Expected + "\n        continue-on-error: true")],
  ["disabled ADM-NEG-06 gate", w => w.replace(adm02Expected, adm02Expected + "\n        if: false")],
  ["wrong ADM-NEG-06 command", w => w.replace("run: node services/api/scripts/v4-observation-unit-serializable-postgres.test.mjs", "run: echo bypass")],
  ["wrong ADM-NEG-06 opt-in", w => w.replace("CAREPOINT_V4_ADM02_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ADM02_ONLY", "CAREPOINT_V4_ADM02_PG_CONFIRM: NO")],
  ["duplicate ADM-NEG-06 gate", w => w.replace("      - " + adm02Expected, "      - " + adm02Expected + "\n      - " + adm02Expected)],
]) {
  test("reject " + name, () => {
    verify(workflow);
    const updated = mutate(workflow);
    assert.notEqual(updated, workflow);
    assert.throws(() => verify(updated));
  });
}

for (const [name, mutate] of [
  ["missing clinical dimension PG gate", w => w.replace("      - " + dimensionExpected + "\n", "")],
  ["disabled clinical dimension PG gate", w => w.replace(dimensionExpected, dimensionExpected + "\n        if: false")],
  ["ignored clinical dimension PG gate", w => w.replace(dimensionExpected, dimensionExpected + "\n        continue-on-error: true")],
  ["wrong clinical dimension PG command", w => w.replace("run: node services/api/scripts/v4-unit-dimension-integrity-postgres.test.mjs", "run: echo bypass")],
  ["wrong clinical dimension PG opt-in", w => w.replace("CAREPOINT_V4_UNIT_DIMENSION_TEST: DISPOSABLE_SYNTHETIC_ONLY", "CAREPOINT_V4_UNIT_DIMENSION_TEST: NO")],
  ["duplicate clinical dimension PG gate", w => w.replace("      - " + dimensionExpected, "      - " + dimensionExpected + "\n      - " + dimensionExpected)],
]) {
  test("reject " + name, () => {
    verify(workflow);
    const changed = mutate(workflow);
    assert.notEqual(changed, workflow);
    assert.throws(() => verify(changed));
  });
}

for (const [name, mutate] of [
  ["missing metric version PostgreSQL gate", w => w.replace("      - " + metricVersionExpected + "\n", "")],
  ["disabled metric version PostgreSQL gate", w => w.replace(metricVersionExpected, metricVersionExpected + "\n        if: false")],
  ["ignored metric version PostgreSQL gate", w => w.replace(metricVersionExpected, metricVersionExpected + "\n        continue-on-error: true")],
  ["wrong metric version PostgreSQL command", w => w.replace("run: node services/api/scripts/v4-metric-version-serializable-postgres.test.mjs", "run: echo bypass")],
  ["wrong metric version PostgreSQL opt-in", w => w.replace("CAREPOINT_V4_METRIC_VERSION_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ONLY", "CAREPOINT_V4_METRIC_VERSION_PG_CONFIRM: NO")],
  ["duplicate metric version PostgreSQL gate", w => w.replace("      - " + metricVersionExpected, "      - " + metricVersionExpected + "\n      - " + metricVersionExpected)],
]) {
  test("reject " + name, () => {
    verify(workflow);
    const updated=mutate(workflow);
    assert.notEqual(updated,workflow);
    assert.throws(()=>verify(updated));
  });
}

for(const [name,change] of [
 ["missing metric code PG gate", w => w.replace("      - "+metricCodeExpected+"\n", "")],
 ["skipped metric code PG gate", w => w.replace(metricCodeExpected,metricCodeExpected+"\n        if: false")],
 ["ignored metric code PG gate", w => w.replace(metricCodeExpected,metricCodeExpected+"\n        continue-on-error: true")],
 ["wrong metric code PG command", w => w.replace("run: node services/api/scripts/v4-observation-metric-code-serializable-postgres.test.mjs","run: echo bypass")],
 ["wrong metric code PG opt-in", w => w.replace("CAREPOINT_V4_METRIC_CODE_PG_CONFIRM: DISPOSABLE_SYNTHETIC_ONLY","CAREPOINT_V4_METRIC_CODE_PG_CONFIRM: NO")],
 ["duplicate metric code PG gate", w => w.replace("      - "+metricCodeExpected,"      - "+metricCodeExpected+"\n      - "+metricCodeExpected)],
]){
 test("reject "+name,()=>{
   verify(workflow);
   const mutated=change(workflow);
   assert.notEqual(mutated,workflow);
   assert.throws(()=>verify(mutated));
 });
}
