import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { policyCases, verifyCheckedInRunbook } from
  "../ops/test-v4/v4-policy15-uat-readiness.mjs";
import { independentNegativeCaseIds, validateCheckedInNegative23Intake,
  integratedSourceSha } from "../ops/test-v4/v4-negative23-evidence-intake.mjs";

function assertPartition({ inventory, policy, independent }) {
  assert.equal(inventory.schemaVersion, 1);
  assert.equal(inventory.cases.length, 38);
  assert.equal(policy.length, 15);
  assert.equal(independent.length, 23);
  const all = [...policy, ...independent];
  assert.equal(new Set(all).size, 38, "approved negative case sets must be disjoint");
  assert.deepEqual(all.slice().sort(), inventory.cases.map((item) => item.id).sort(),
    "every authoritative negative test must be accounted for");
  for (const record of inventory.cases) {
    assert.equal(policy.includes(record.id), record.requiresPolicy,
      `incorrect policy dependency for ${record.id}`);
  }
  return Object.freeze({ coveredCases: 38, policyCases: 15, independentCases: 23 });
}

const inventory = JSON.parse(readFileSync(
  new URL("../docs/testing/v4-negative-regression-inventory.json", import.meta.url), "utf8",
));

test("all 38 negative cases are covered once by 15 approved policy cases and 23 independent cases", () => {
  const actual = assertPartition({
    inventory, policy: policyCases, independent: independentNegativeCaseIds,
  });
  assert.deepEqual(actual, { coveredCases: 38, policyCases: 15, independentCases: 23 });
});

test("both acceptance preflights are safe and retain exact integrated source provenance", () => {
  const a = verifyCheckedInRunbook();
  const b = validateCheckedInNegative23Intake();
  assert.equal(a.preparedCaseCount, 15);
  assert.equal(b.independentCases, 23);
  assert.equal(b.evidenceSubmissions, 0);
  assert.equal(b.sourceCandidateSha, integratedSourceSha);
  assert.equal(integratedSourceSha, "68132aa48dd02c87d85a428830ae5415910431ef");
  assert.equal(a.authenticatedUatPass, 0);
  assert.equal(b.uatPasses, 0);
  assert.equal(a.primaryReady, false);
  assert.equal(b.primaryReady, false);
});

for (const [name, make] of [
  ["one omitted case", (fixture) => { fixture.independent.pop(); }],
  ["policy duplicated in independent cases", (fixture) => { fixture.independent[0] = fixture.policy[0]; }],
  ["unlisted extra case", (fixture) => { fixture.independent[0] = "UNLISTED-CASE"; }],
  ["policy classification reversed", (fixture) => { fixture.inventory.cases[0].requiresPolicy = !fixture.inventory.cases[0].requiresPolicy; }],
  ["missing inventory item", (fixture) => { fixture.inventory.cases.pop(); }],
  ["duplicated policy case", (fixture) => { fixture.policy[1] = fixture.policy[0]; }],
  ["wrong policy length", (fixture) => { fixture.policy.push("TR-NEG-02"); }],
]) {
  test("negative38 partition rejects " + name, () => {
    const f = {
      inventory: structuredClone(inventory),
      policy: [...policyCases],
      independent: [...independentNegativeCaseIds],
    };
    make(f);
    assert.throws(() => assertPartition(f));
  });
}
