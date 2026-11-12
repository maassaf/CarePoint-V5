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
  assert.match(steps[position+1]||"",/^name: Execute guarded rich synthetic reset against PostgreSQL 16\n/);
}
test("real PostgreSQL synthetic invariants require mandatory CI stage after migrations before fixtures",()=>verify(workflow));
for(const [name,mutate] of [
 ["missing",(w)=>w.replace("      - "+expected+"\n","")],
 ["ignored",(w)=>w.replace(expected,expected+"\n        continue-on-error: true")],
 ["disabled",(w)=>w.replace(expected,expected+"\n        if: false")],
 ["wrong command",(w)=>w.replace("run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs","run: echo bypass")],
 ["or true",(w)=>w.replace("run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs","run: node services/api/scripts/v4-isolated-postgres-concurrency-smoke.cjs || true")],
 ["no opt in",(w)=>w.replace('CAREPOINT_V4_ISOLATED_PG_CONCURRENCY: "1"','CAREPOINT_V4_ISOLATED_PG_CONCURRENCY: "0"')],
 ["wrong order",(w)=>w.replace("      - "+expected+"\n      - name: Execute guarded rich synthetic reset against PostgreSQL 16","      - name: Execute guarded rich synthetic reset against PostgreSQL 16")],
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
