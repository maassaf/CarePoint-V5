import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const project = new URL("../", import.meta.url);
const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8");
const gateName = "Verify ADM-02 status-only unit updates";
const gateRun = "node .ci/v4-adm02-unit-status-contract.mjs";

function verify(text) {
  const job = text.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(job, "node-build must exist");
  assert.doesNotMatch(job, /^    (?:if|continue-on-error):/m, "job must not be optional");
  const steps = job.split(/^      - /m).slice(1);
  const positions = steps.flatMap((step, index) => step.startsWith("name: " + gateName + "\n") ? [index] : []);
  assert.equal(positions.length, 1, "exactly one ADM-02 gate is required");
  const i = positions[0];
  assert.match(steps[i - 2] ?? "", /^name: Verify V4 PR branch policy\n        run: node \.ci\/v4-test-pr-branch-contract\.mjs\s*$/);
  assert.match(steps[i - 1] ?? "", /^name: Verify negative regression specification integrity\n        run: node \.ci\/v4-negative-regression-matrix-contract\.mjs\s*$/);
  assert.equal(steps[i].trim(), "name: " + gateName + "\n        run: " + gateRun);
  assert.match(steps[i + 1] ?? "", /^name: Verify unverified refund status fail-closed policy\n        run: node --test services\/api\/scripts\/finance-refund-reconciliation-policy-smoke\.mjs\s*$/);
  assert.match(steps[i + 2] ?? "", /^run: npm ci\s*$/);
}

test("ADM-02 gate is mandatory, single, immediately before refund policy and dependency install", () => {
  verify(workflow);
  const result = spawnSync(process.execPath, [".ci/v4-adm02-unit-status-contract.mjs"], { cwd: project, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "ADM02_SOURCE_CONTRACT_PASS sourceOnly=true nestRuntimeExecuted=false");
});
for (const [name, mutate] of [
  ["missing", w => w.replace(/^      - name: Verify ADM-02 status-only unit updates\n        run: node \.ci\/v4-adm02-unit-status-contract\.mjs\n/m, "")],
  ["optional", w => w.replace("run: " + gateRun, "run: " + gateRun + "\n        if: false")],
  ["ignored", w => w.replace("run: " + gateRun, "run: " + gateRun + "\n        continue-on-error: true")],
  ["renamed command", w => w.replace("run: " + gateRun, "run: echo bypass")],
  ["shell bypass", w => w.replace("run: " + gateRun, "run: " + gateRun + " || true")],
  ["duplicate", w => w.replace("      - name: " + gateName, "      - name: " + gateName + "\n        run: " + gateRun + "\n      - name: " + gateName)],
  ["misordered", w => w.replace("      - name: " + gateName + "\n        run: " + gateRun + "\n      - name: Verify unverified refund status fail-closed policy", "      - name: Verify unverified refund status fail-closed policy\n        run: " + gateRun + "\n      - name: " + gateName)],
]) {
  test("reject " + name + " gate variant", () => {
    verify(workflow);
    const altered = mutate(workflow);
    assert.notEqual(altered, workflow, "mutation must change fixture");
    assert.throws(() => verify(altered));
  });
}
