import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { verifyCheckedInRunbook, verifyPolicy15Runbook } from
  "../ops/test-v4/v4-policy15-uat-readiness.mjs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const baseline = () => ({
  inventory: JSON.parse(read("docs/testing/v4-negative-regression-inventory.json")),
  matrix: read("docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md"),
  ledger: JSON.parse(read("docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json")),
  runbook: read("docs/testing/CAREPOINT_V4_APPROVED_POLICY15_AUTHENTICATED_UAT_RUNBOOK_2026-11-14.md"),
});
const rowPattern = /^\| TR-NEG-01 \|[^\n]*\| NOT_RUN \|$/m;

test("A1+B1+C1+D1 UAT runbook covers all 15 policies without inventing PASS", () => {
  const verified = verifyCheckedInRunbook();
  assert.equal(verified.status, "POLICY15_UAT_RUNBOOK_READY_NOT_EXECUTED");
  assert.equal(verified.preparedCaseCount, 15);
  assert.equal(verified.sourceNegativeTotal, 38);
  assert.equal(verified.clinicalSelectedTotal, 52);
  assert.equal(verified.authenticatedUatPass, 0);
  assert.equal(verified.primaryReady, false);
});

for (const [name, edit] of [
  ["missing transport case", (f) => { f.runbook = f.runbook.replace(rowPattern, ""); }],
  ["duplicated case", (f) => {
    const row = f.runbook.match(rowPattern)?.[0];
    assert.ok(row);
    f.runbook += "\n" + row + "\n";
  }],
  ["unapproved case", (f) => { f.runbook = f.runbook.replace("| TR-NEG-01 |", "| TR-NEG-02 |"); }],
  ["fictional UAT PASS", (f) => { f.runbook = f.runbook.replace(rowPattern, (row) => row.replace("| NOT_RUN |", "| PASS |")); }],
  ["fictional UAT FAIL", (f) => { f.runbook = f.runbook.replace(rowPattern, (row) => row.replace("| NOT_RUN |", "| FAIL |")); }],
  ["omitted negative evidence", (f) => {
    f.runbook = f.runbook.replace(rowPattern, (row) => {
      const cells = row.split("|");
      cells[3] = " no evidence ";
      return cells.join("|");
    });
  }],
  ["D2 accidentally enabled", (f) => { f.runbook = f.runbook.replace("D2 is disabled until an actual PSP contract", "D2 is enabled without a PSP contract"); }],
  ["missing source commit", (f) => { f.runbook = f.runbook.replace("68132aa48dd02c87d85a428830ae5415910431ef", "0000000000000000000000000000000000000000"); }],
  ["false PRIMARY_READY", (f) => { f.runbook = f.runbook.replace("PRIMARY_READY = false", "PRIMARY_READY = true"); }],
  ["false clinical PASS", (f) => { f.ledger.selectedCases[0].status = "PASS"; }],
  ["false financial negative PASS", (f) => { f.ledger.negativeCases[0].status = "PASS"; }],
  ["rewritten source provenance", (f) => { f.ledger.candidateSha = "68132aa48dd02c87d85a428830ae5415910431ef"; }],
  ["missing negative case inventory", (f) => { f.inventory.cases = f.inventory.cases.filter((item) => item.id !== "FIN-NEG-14"); }],
  ["wrong policy membership", (f) => { f.inventory.cases.find((item) => item.id === "PAT-NEG-06").requiresPolicy = false; }],
  ["deleted authoritative matrix case", (f) => { f.matrix = f.matrix.replace(/^\| FIN-NEG-09 \|[^\n]*\n/m, ""); }],
  ["false migration execution", (f) => { f.runbook = f.runbook.replace("actual database scenarios remain **NOT_RUN**", "actual database scenarios remain **PASS**"); }],
]) {
  test("reject " + name + " in approved policy15 UAT preparation", () => {
    const fixture = baseline();
    edit(fixture);
    assert.throws(() => verifyPolicy15Runbook(fixture));
  });
}
