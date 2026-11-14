import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const policyCases = Object.freeze([
  "TR-NEG-01", "TR-NEG-03", "TR-NEG-04", "TR-NEG-05",
  "PAT-NEG-01", "PAT-NEG-02", "PAT-NEG-06",
  "FIN-NEG-01", "FIN-NEG-02", "FIN-NEG-03", "FIN-NEG-04",
  "FIN-NEG-08", "FIN-NEG-09", "FIN-NEG-13", "FIN-NEG-14",
]);
const expected = [...policyCases].sort();

export function verifyPolicy15Runbook({ inventory, matrix, ledger, runbook }) {
  assert.equal(inventory.schemaVersion, 1);
  assert.equal(inventory.cases.length, 38);
  const sourceCases = inventory.cases.filter((entry) => entry.requiresPolicy);
  assert.equal(sourceCases.length, 15);
  assert.deepEqual(sourceCases.map((item) => item.id).sort(), expected);

  const matrixIds = matrix.split(/\r?\n/)
    .map((line) => /^\| ((?:TR|PAT|FIN)-NEG-\d{2}) \|/.exec(line)?.[1])
    .filter(Boolean);
  for (const id of expected) {
    assert.equal(matrixIds.filter((value) => value === id).length, 1,
      `matrix must define the independent expected outcome for ${id}`);
  }

  assert.match(runbook, /\*\*Decision authority:\*\* Project user expressly approved \*\*A1 \+ B1 \+ C1 \+ D1\*\*/);
  assert.match(runbook, /D2 is disabled until an actual PSP contract/);
  assert.match(runbook, /68132aa48dd02c87d85a428830ae5415910431ef/);
  assert.match(runbook, /All case execution states: NOT_RUN/);
  assert.match(runbook, /PRIMARY_READY = false/);
  assert.match(runbook, /actual database scenarios remain \*\*NOT_RUN\*\*/);
  assert.match(runbook, /never moves real funds/);

  const rows = runbook.split(/\r?\n/).filter((line) =>
    /^\| (?:TR|PAT|FIN)-NEG-\d{2} \|/.test(line));
  const observed = new Set();
  for (const line of rows) {
    const cells = line.split("|").slice(1, -1).map((value) => value.trim());
    assert.equal(cells.length, 4, "each case must have four visible table cells");
    const [id, procedure, evidence, state] = cells;
    assert.ok(!observed.has(id), `duplicate runbook case ${id}`);
    assert.ok(policyCases.includes(id), `unapproved case added to the 15: ${id}`);
    assert.ok(procedure.length >= 24, `missing synthetic procedure for ${id}`);
    assert.ok(evidence.length >= 48, `missing independently reviewable evidence for ${id}`);
    assert.equal(state, "NOT_RUN", `never invent UAT PASS/FAIL for ${id}`);
    observed.add(id);
  }
  assert.equal(rows.length, 15);
  assert.deepEqual([...observed].sort(), expected);

  assert.equal(ledger.selectedTotal, 52);
  assert.equal(ledger.selectedCases.length, 52);
  assert.equal(ledger.negativeTotal, 38);
  assert.equal(ledger.negativeCases.length, 38);
  assert.equal(ledger.candidateSha, "36e92aff1e63195c8146eeabd7abab5c784ee774",
    "historical ledger cannot be silently rebound to a new source candidate");
  assert.equal(ledger.primaryReady, false);
  assert.equal(ledger.authenticatedUatExecuted, false);
  assert.equal(ledger.clinicalUatExecuted, false);
  assert.equal(ledger.selectedCases.filter((item) => item.status === "PASS").length, 0);
  assert.equal(ledger.negativeCases.filter((item) => item.status === "PASS").length, 0);
  for (const id of expected) {
    const original = ledger.negativeCases.find((item) => item.id === id);
    assert.ok(original);
    assert.equal(original.status, "BLOCKED_POLICY",
      "old evidence ledger must be preserved as historical provenance");
    assert.equal(original.evidence.length, 0);
  }

  return {
    status: "POLICY15_UAT_RUNBOOK_READY_NOT_EXECUTED",
    policyDecision: "A1+B1+C1+D1",
    preparedCaseCount: 15,
    sourceNegativeTotal: 38,
    clinicalSelectedTotal: 52,
    authenticatedUatPass: 0,
    actualPostgresUatPass: 0,
    primaryReady: false,
  };
}

function readRelative(relativePath) {
  return readFileSync(new URL("../../" + relativePath, import.meta.url), "utf8");
}
export function verifyCheckedInRunbook() {
  return verifyPolicy15Runbook({
    inventory: JSON.parse(readRelative("docs/testing/v4-negative-regression-inventory.json")),
    matrix: readRelative("docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md"),
    ledger: JSON.parse(readRelative("docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json")),
    runbook: readRelative("docs/testing/CAREPOINT_V4_APPROVED_POLICY15_AUTHENTICATED_UAT_RUNBOOK_2026-11-14.md"),
  });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(verifyCheckedInRunbook()));
}
