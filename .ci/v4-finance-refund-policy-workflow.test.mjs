import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
const project = new URL("../", import.meta.url);
const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8");
const stepName = "Verify unverified refund status fail-closed policy";
const command = "node --test services/api/scripts/finance-refund-reconciliation-policy-smoke.mjs";
function verify(source) {
  const job = source.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(job, "node-build must exist");
  assert.doesNotMatch(job, /^    (?:if|continue-on-error):/m);
  const steps = job.split(/^      - /m).slice(1);
  const positions = steps.flatMap((s,i) => s.startsWith("name: " + stepName + "\n") ? [i] : []);
  assert.equal(positions.length, 1, "one unskipped refund-policy gate is required");
  const i = positions[0];
  assert.match(steps[i-1] ?? "", /^name: Verify ADM-02 status-only unit updates\n        run: node \.ci\/v4-adm02-unit-status-contract\.mjs\s*$/);
  assert.equal(steps[i].trim(), "name: " + stepName + "\n        run: " + command);
  assert.match(steps[i+1] ?? "", /^run: npm ci\s*$/);
}
test("the source-only refund provenance policy is a mandatory preinstall gate", () => {
  verify(workflow);
  const result = spawnSync(process.execPath, ["--test", "services/api/scripts/finance-refund-reconciliation-policy-smoke.mjs"], {
    cwd: project, encoding: "utf8",
    // Nested node:test processes inherit a binary IPC reporter marker unless
    // we remove the parent's NODE_TEST_CONTEXT from the child environment.
    env: Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== "NODE_TEST_CONTEXT")),
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /# pass 8/);
  assert.match(result.stdout, /# fail 0/);
});
for (const [name, mutate] of [
  ["missing", (w) => w.replace("      - name: " + stepName + "\n        run: " + command + "\n", "")],
  ["optional", (w) => w.replace("run: " + command, "run: " + command + "\n        if: false")],
  ["ignored", (w) => w.replace("run: " + command, "run: " + command + "\n        continue-on-error: true")],
  ["wrong command", (w) => w.replace("run: " + command, "run: echo unsafe")],
  ["shell bypass", (w) => w.replace("run: " + command, "run: " + command + " || true")],
  ["duplicate gate", (w) => w.replace("      - name: " + stepName, "      - name: " + stepName + "\n        run: " + command + "\n      - name: " + stepName)],
  ["misordered", (w) => w.replace("      - name: " + stepName + "\n        run: " + command + "\n      - run: npm ci", "      - run: npm ci\n      - name: " + stepName + "\n        run: " + command)],
]) {
  test("reject " + name + " provenance-gate variant", () => {
    verify(workflow);
    const changed = mutate(workflow);
    assert.notEqual(changed, workflow);
    assert.throws(() => verify(changed));
  });
}
