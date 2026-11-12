import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { auditPrFanout, scanRepository } from "./v4-forgejo-pr-preflight.mjs";
const f = (name, source) => ({ name, source });
test("real main PR has other workflows and is blocked", () => {
  const r = scanRepository(new URL("../.github/workflows/", import.meta.url).pathname);
  assert.ok(r.possibleWorkflows >= 30);
  assert.ok(r.unfilteredWorkflows >= 2);
  assert.ok(r.otherThanV4 > 0);
  assert.equal(r.runnerCpuMemoryLimitsAttested, false);
  assert.equal(r.safeToOpenAutomatically, false);
  for (const name of ["ci.yml", "security-analysis.yml", "v4-test.yml"]) {
    assert.ok(r.workflows.some((item) => item.name === name));
  }
});
test("null pull_request counts, unlike push-only", () => {
  const r = auditPrFanout([f("ci.yml", "on:\n  pull_request:\njobs:\n  test: {}\n"),
    f("other.yml", "on:\n  push:\n    branches: [main]\njobs:\n  test: {}\n")]);
  assert.equal(r.possibleWorkflows, 1);
  assert.equal(r.unfilteredWorkflows, 1);
  assert.equal(r.possibleJobsUpperBound, 1);
});
test("branch patterns are not overbroad", () => {
  const wf = f("x.yml", "on:\n  pull_request:\n    branches: [desarrollo, release/**]\njobs:\n  test: {}\n");
  assert.equal(auditPrFanout([wf], "main").possibleWorkflows, 0);
  assert.equal(auditPrFanout([wf], "release/2026").possibleWorkflows, 1);
});
test("branch ignore is effective", () => {
  const wf = f("x.yml", "on:\n  pull_request:\n    branches-ignore: [main]\njobs:\n  test: {}\n");
  assert.equal(auditPrFanout([wf], "main").possibleWorkflows, 0);
  assert.equal(auditPrFanout([wf], "desarrollo").possibleWorkflows, 1);
});
test("path filters never imply safe to open", () => {
  const r = auditPrFanout([f("x.yml", "on:\n  pull_request:\n    paths: ['services/**']\njobs:\n  test: {}\n")]);
  assert.equal(r.possibleWorkflows, 1);
  assert.equal(r.unfilteredWorkflows, 0);
  assert.equal(r.safeToOpenAutomatically, false);
});
test("pull_request_target remains visible", () => {
  const r = auditPrFanout([f("danger.yml", "on:\n  pull_request_target:\njobs:\n  test: {}\n")]);
  assert.equal(r.pullRequestTargetWorkflows, 1);
});
test("malformed YAML fails closed", () => {
  assert.throws(() => auditPrFanout([f("broken.yml", "on:\n  pull_request: [")]), /Invalid YAML/);
});
test("unsupported list triggers fail closed", () => {
  assert.throws(() => auditPrFanout([f("list.yml", "on: [pull_request]\njobs:\n  test: {}\n")]), /Unsupported workflow/);
});
test("CLI exits 2 rather than pretending permission", () => {
  const p = spawnSync(process.execPath, [new URL("./v4-forgejo-pr-preflight.mjs", import.meta.url).pathname, "main"], { encoding: "utf8" });
  assert.equal(p.status, 2, p.stderr);
  assert.equal(JSON.parse(p.stdout).status, "PR_PREFLIGHT_BLOCKED");
});

test("real main PR inventories Mac runners, shared labels and potential publication permissions", () => {
  const result = scanRepository(new URL("../.github/workflows/", import.meta.url).pathname);
  assert.ok(result.sharedOrUnverifiedJobCount >= 30);
  assert.ok(result.macOSJobCount >= 1);
  assert.ok(result.jobRunnerLabels.some((item) => item.declaredRunner === "macos-15"));
  assert.ok(result.potentialExternalWriteWorkflows.includes("release1-immutable-containers.yml"));
  assert.equal(result.safeToOpenAutomatically, false);
});

test("read-only audit reports potential external writes without certifying deployment", () => {
  const input = f("release.yml", 'on:\n  pull_request:\npermissions:\n  packages: write\njobs:\n  publish:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: echo dormant\n');
  const result = auditPrFanout([input]);
  assert.equal(result.sharedOrUnverifiedJobCount, 1);
  assert.equal(result.macOSJobCount, 0);
  assert.deepEqual(result.potentialExternalWriteWorkflows, ["release.yml"]);
  assert.equal(result.safeToOpenAutomatically, false);
});

test("mixed runner labels never imply isolated PR acceptance", () => {
  const input = f("mixed.yml", 'on:\n  pull_request:\njobs:\n  linux:\n    runs-on: v4-ci-isolated\n  ios:\n    runs-on: macos-15\n');
  const result = auditPrFanout([input]);
  assert.equal(result.sharedOrUnverifiedJobCount, 1);
  assert.equal(result.macOSJobCount, 1);
  assert.equal(result.possibleJobsUpperBound, 2);
  assert.equal(result.safeToOpenAutomatically, false);
});
