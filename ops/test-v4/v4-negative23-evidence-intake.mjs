/**
 * Synthetic-only negative UAT evidence intake.
 * This validates the provenance and completeness of a review queue; it NEVER
 * converts evidence to PASS or writes into the historical UAT ledger.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const integratedSourceSha = "68132aa48dd02c87d85a428830ae5415910431ef";
export const independentNegativeCaseIds = Object.freeze([
  "TR-NEG-02", "TR-NEG-06",
  "PAT-NEG-03", "PAT-NEG-04", "PAT-NEG-05", "PAT-NEG-07",
  ...Array.from({ length: 11 }, (_, i) => `ADM-NEG-${String(i + 1).padStart(2, "0")}`),
  "FIN-NEG-05", "FIN-NEG-06", "FIN-NEG-07",
  "FIN-NEG-10", "FIN-NEG-11", "FIN-NEG-12",
]);
const sha40 = /^[a-f0-9]{40}$/;
const sha256 = /^[a-f0-9]{64}$/;
const utcTimestamp = (value) => typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));
const present = (value) => typeof value === "string" && value.trim().length > 0;

const root = new URL("../../", import.meta.url);
function json(file) { return JSON.parse(readFileSync(new URL(file, root), "utf8")); }
const ids = new Set(independentNegativeCaseIds);

export function validateNegative23EvidenceIntake({ manifest, inventory, historicalLedger }) {
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.kind, "synthetic-negative23-evidence-intake");
  assert.equal(manifest.candidateSha, integratedSourceSha);
  assert.match(manifest.candidateSha, sha40);
  assert.equal(manifest.sourceBranch, "integration/v4-approved-policies-a1-b1-c1-d1-20261114");
  assert.equal(manifest.environmentSafety, "MUST_ATTEST_DISPOSABLE_EXACT_SHA");
  assert.equal(manifest.officialForgejoCi, "NOT_VERIFIED");
  assert.equal(manifest.authenticatedUatStatus, "NOT_EXECUTED");
  assert.equal(manifest.primaryReady, false);
  assert.equal(manifest.releaseApproved, false);
  assert.equal(manifest.evidenceDoesNotEqualUatPass, true);
  assert.equal(manifest.independentCaseCount, 23);
  assert.equal(manifest.policyDependentCount, 15);

  assert.equal(inventory.schemaVersion, 1);
  assert.equal(inventory.cases.length, 38);
  const expected = inventory.cases.filter((c) => c.requiresPolicy === false);
  assert.equal(expected.length, 23);
  assert.deepEqual(expected.map((x) => x.id).sort(), [...ids].sort());

  assert.equal(historicalLedger.candidateSha, "36e92aff1e63195c8146eeabd7abab5c784ee774");
  assert.equal(historicalLedger.selectedTotal, 52);
  assert.equal(historicalLedger.negativeTotal, 38);
  assert.equal(historicalLedger.primaryReady, false);
  assert.equal(historicalLedger.selectedCases.filter((x) => x.status === "PASS").length, 0);
  assert.equal(historicalLedger.negativeCases.filter((x) => x.status === "PASS").length, 0);
  assert.equal(manifest.items?.length, 23);
  const encountered = new Set();
  let submissions = 0;
  for (const item of manifest.items) {
    assert.ok(item && typeof item === "object" && !Array.isArray(item));
    assert.ok(ids.has(item.id), `unknown or policy-dependent case: ${item.id}`);
    assert.ok(!encountered.has(item.id), `duplicate case: ${item.id}`);
    encountered.add(item.id);
    assert.equal(item.requiresPolicy, false);
    assert.ok(["TRANSPORT","PATIENT","ADMIN","FINANCE"].includes(item.workstream));
    assert.equal(item.workstream,
      item.id.startsWith("TR-") ? "TRANSPORT" :
        item.id.startsWith("PAT-") ? "PATIENT" :
          item.id.startsWith("ADM-") ? "ADMIN" : "FINANCE");
    assert.ok(["NOT_SUBMITTED","SUBMITTED","NEEDS_CORRECTION"].includes(item.intakeStatus));
    assert.notEqual(item.intakeStatus, "PASS");
    assert.equal(item.clinicalUatResult, "NOT_RUN",
      "an evidence intake cannot promote an authenticated UAT case");
    assert.equal(item.releaseGateSatisfied, false);
    assert.ok(Array.isArray(item.artifacts));
    if (item.intakeStatus === "NOT_SUBMITTED") {
      assert.deepEqual(item.artifacts, []);
      for (const field of ["actorRole","fixtureId","actualServedApiSha","actualServedFrontendSha",
        "executedAt","executedBy","independentReviewer","environmentAttestationSha256",
        "observedOutcome"]) {
        assert.equal(item[field], null, `${item.id} unsubmitted evidence cannot claim ${field}`);
      }
    } else {
      submissions++;
      assert.ok(present(item.actorRole) && present(item.fixtureId));
      assert.match(item.actualServedApiSha ?? "", sha40);
      assert.equal(item.actualServedApiSha, integratedSourceSha);
      if (["TRANSPORT","PATIENT"].includes(item.workstream)) {
        assert.equal(item.actualServedFrontendSha, integratedSourceSha);
      }
      assert.ok(utcTimestamp(item.executedAt));
      assert.ok(present(item.executedBy) && present(item.independentReviewer));
      assert.notEqual(item.executedBy, item.independentReviewer);
      assert.match(item.environmentAttestationSha256 ?? "", sha256);
      assert.ok(present(item.observedOutcome));
      assert.ok(item.artifacts.length >= 2,
        `${item.id} must include raw HTTP trace and independent DB/audit evidence`);
      const types = new Set();
      for (const artifact of item.artifacts) {
        assert.ok(["HTTP_TRACE","DB_SNAPSHOT","AUDIT_EVENT","SCREENSHOT"].includes(artifact.type));
        types.add(artifact.type);
        assert.ok(present(artifact.immutableReference));
        assert.match(artifact.sha256 ?? "", sha256);
        assert.ok(utcTimestamp(artifact.capturedAt));
        assert.equal(artifact.containsRealPhi, false);
        assert.equal(artifact.containsRealPaymentSecrets, false);
      }
      assert.ok(types.has("HTTP_TRACE"));
      assert.ok(types.has("DB_SNAPSHOT") || types.has("AUDIT_EVENT"));
      assert.equal(item.pspLivePaymentExecuted, false);
    }
  }
  assert.deepEqual([...encountered].sort(), [...ids].sort());
  assert.ok(submissions >= 0);
  return Object.freeze({
    status: "NEGATIVE23_EVIDENCE_INTAKE_VALID_NO_UAT_PROMOTION",
    sourceCandidateSha: integratedSourceSha,
    independentCases: 23,
    evidenceSubmissions: submissions,
    uatPasses: 0,
    primaryReady: false,
  });
}

export function validateCheckedInNegative23Intake() {
  return validateNegative23EvidenceIntake({
    manifest: json("docs/testing/v4-negative23-evidence-intake-2026-11-15.json"),
    inventory: json("docs/testing/v4-negative-regression-inventory.json"),
    historicalLedger: json("docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json"),
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(validateCheckedInNegative23Intake()));
}
