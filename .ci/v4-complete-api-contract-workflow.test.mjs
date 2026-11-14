import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8");
const step = [
  "      - name: Verify complete API contract regression suite",
  "        env:",
  "          NODE_ENV: test",
  "        run: npm --workspace @carepoint/api test",
].join("\n");

function verifyCompleteApiContractLane(source) {
  const start = source.indexOf("\n  node-build:\n");
  const end = source.indexOf("\n  flutter-web:\n", start);
  assert.ok(start !== -1 && end > start, "node-build must remain separate from Flutter jobs");
  const nodeLane = source.slice(start, end);

  assert.match(nodeLane, /runs-on:[^\n]*v4-ci-isolated/, "V4 Node must use isolated Forgejo runner");
  const checkout = nodeLane.indexOf("      - name: Check out exact candidate");
  const install = nodeLane.indexOf("      - run: npm ci\n");
  const sourceGate = nodeLane.indexOf("        run: node .ci/v4-source-regression-suite.mjs\n");
  const buildShared = nodeLane.indexOf("      - name: Build shared packages before application workspaces");
  const fullBuild = nodeLane.indexOf("      - run: npm run build\n");
  const apiSuite = nodeLane.indexOf(step + "\n");
  const compiledSmokes = nodeLane.indexOf("      - name: Verify compiled API domain engines");
  assert.ok([checkout, install, sourceGate, buildShared, fullBuild, apiSuite, compiledSmokes]
    .every((position) => position >= 0), "all mandatory ordered Node gates must remain");
  assert.ok(checkout < install && install < sourceGate && sourceGate < buildShared &&
    buildShared < fullBuild && fullBuild < apiSuite && apiSuite < compiledSmokes,
    "API suite must run after exact-source checkout/install/build and before compiled domain checks");
  assert.equal(nodeLane.split("Verify complete API contract regression suite").length - 1, 1,
    "complete API regression stage must be unique");
  assert.equal(nodeLane.split("npm --workspace @carepoint/api test").length - 1, 1,
    "complete API test command must be unique");
  const afterStep = nodeLane.slice(apiSuite + step.length);
  assert.ok(afterStep.startsWith("\n      - name: Verify compiled API domain engines"),
    "the complete regression stage must not contain a conditional, ignored error or extra commands");
  assert.doesNotMatch(nodeLane, /continue-on-error:\s*true/,
    "API gate must fail the CI job when regressions fail");
  return true;
}

test("exact-candidate Node CI executes complete 128-stage API suite after build", () => {
  assert.equal(verifyCompleteApiContractLane(workflow), true);
});

test("deleting the API suite cannot silently skip its mandatory contract", () => {
  assert.throws(() => verifyCompleteApiContractLane(workflow.replace(step + "\n", "")));
});

test("redirecting the suite to the Admin workspace is rejected", () => {
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace("npm --workspace @carepoint/api test", "npm --workspace @carepoint/admin test")));
});

test("replacing the suite with a mocked success is rejected", () => {
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace("npm --workspace @carepoint/api test", "echo API_TESTS_PASSED")));
});

test("allowing failure or adding a condition to the suite is rejected", () => {
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace("        env:\n          NODE_ENV: test\n", "        continue-on-error: true\n        env:\n          NODE_ENV: test\n")));
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace("        run: npm --workspace @carepoint/api test",
      "        if: false\n        run: npm --workspace @carepoint/api test")));
});

test("running API regressions before build or after the compiled checks is rejected", () => {
  const fullBuild = "      - run: npm run build\n";
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace(fullBuild + step + "\n", step + "\n" + fullBuild)));
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace(step + "\n      - name: Verify compiled API domain engines",
      "      - name: Verify compiled API domain engines")
      .replace("\n  flutter-web:", "\n" + step + "\n  flutter-web:")));
});

test("duplicating the mandatory API stage is rejected", () => {
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace(step + "\n", step + "\n" + step + "\n")));
});

test("moving the job to an unscoped Forgejo runner is rejected", () => {
  assert.throws(() => verifyCompleteApiContractLane(
    workflow.replace("|| 'v4-ci-isolated'", "|| 'ubuntu-24.04'")));
});
