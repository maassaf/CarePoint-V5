import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { independentNegativeCaseIds, integratedSourceSha,
  validateNegative23EvidenceIntake, validateCheckedInNegative23Intake,
} from "../ops/test-v4/v4-negative23-evidence-intake.mjs";

const root = new URL("../", import.meta.url);
const fromJson = (file) => JSON.parse(readFileSync(new URL(file, root), "utf8"));
const fixture = () => ({
  manifest: fromJson("docs/testing/v4-negative23-evidence-intake-2026-11-15.json"),
  inventory: fromJson("docs/testing/v4-negative-regression-inventory.json"),
  historicalLedger: fromJson("docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json"),
});
const sha64 = "a".repeat(64);
const timestamp = "2026-11-15T00:00:00.000Z";
const syntheticEvidence = (type) => ({
  type, immutableReference: "synthetic://disposable-evidence/" + type,
  sha256: sha64, capturedAt: timestamp,
  containsRealPhi: false, containsRealPaymentSecrets: false,
});
function submitSyntheticExample(data) {
  const item = data.manifest.items.find((x) => x.id === "TR-NEG-02");
  assert.ok(item);
  Object.assign(item, {
    intakeStatus: "SUBMITTED",
    actorRole: "OTHER_PROVIDER",
    fixtureId: "synthetic-transport-responders",
    actualServedApiSha: integratedSourceSha,
    actualServedFrontendSha: integratedSourceSha,
    executedAt: timestamp,
    executedBy: "synthetic-executor",
    independentReviewer: "separate-reviewer",
    environmentAttestationSha256: sha64,
    observedOutcome: "Synthetic submitted record, not authenticated UAT",
    artifacts: [syntheticEvidence("HTTP_TRACE"), syntheticEvidence("DB_SNAPSHOT")],
    pspLivePaymentExecuted: false,
  });
  return item;
}

test("negative23 manifest is explicitly empty, exhaustive, and cannot promote UAT", () => {
  assert.equal(independentNegativeCaseIds.length, 23);
  const result = validateCheckedInNegative23Intake();
  assert.equal(result.status, "NEGATIVE23_EVIDENCE_INTAKE_VALID_NO_UAT_PROMOTION");
  assert.equal(result.independentCases, 23);
  assert.equal(result.evidenceSubmissions, 0);
  assert.equal(result.uatPasses, 0);
  assert.equal(result.primaryReady, false);
});

test("synthetic evidence intake can be structurally reviewed without claiming UAT PASS", () => {
  const data = fixture();
  submitSyntheticExample(data);
  const result = validateNegative23EvidenceIntake(data);
  assert.equal(result.evidenceSubmissions, 1);
  assert.equal(result.uatPasses, 0);
  assert.equal(result.primaryReady, false);
});

for (const [name, mutate] of [
  ["changed source SHA", (d) => { d.manifest.candidateSha = "0".repeat(40); }],
  ["changed source branch", (d) => { d.manifest.sourceBranch = "main"; }],
  ["unsupported official CI claim", (d) => { d.manifest.officialForgejoCi = "PASS"; }],
  ["fake authenticated UAT", (d) => { d.manifest.authenticatedUatStatus = "COMPLETE"; }],
  ["promoted PRIMARY_READY", (d) => { d.manifest.primaryReady = true; }],
  ["fake release approval", (d) => { d.manifest.releaseApproved = true; }],
  ["missing original 15 policy gates", (d) => { d.manifest.policyDependentCount = 0; }],
  ["missing independent case", (d) => { d.manifest.items.pop(); }],
  ["duplicated independent case", (d) => { d.manifest.items[1].id = d.manifest.items[0].id; }],
  ["injected policy-dependent case", (d) => { d.manifest.items[0].id = "PAT-NEG-01"; }],
  ["altered policy classification", (d) => { d.manifest.items[0].requiresPolicy = true; }],
  ["altered case workstream", (d) => { d.manifest.items[0].workstream = "FINANCE"; }],
  ["fabricated PASS in intake", (d) => { d.manifest.items[0].intakeStatus = "PASS"; }],
  ["fabricated clinical PASS", (d) => { d.manifest.items[0].clinicalUatResult = "PASS"; }],
  ["hidden evidence on unsubmitted case", (d) => { d.manifest.items[0].artifacts = [syntheticEvidence("HTTP_TRACE")]; }],
  ["fake execution timestamp on unsubmitted case", (d) => { d.manifest.items[0].executedAt = timestamp; }],
  ["historical clinical ledger modified", (d) => { d.historicalLedger.selectedCases[0].status = "PASS"; }],
  ["historical negative ledger modified", (d) => { d.historicalLedger.negativeCases[0].status = "PASS"; }],
  ["historical SHA repointed", (d) => { d.historicalLedger.candidateSha = integratedSourceSha; }],
  ["inventory policy removed", (d) => { d.inventory.cases[0].requiresPolicy = false; }],
  ["manifest case missing a required field", (d) => { delete d.manifest.items[0].releaseGateSatisfied; }],
]) {
  test("reject " + name, () => {
    const data = fixture();
    mutate(data);
    assert.throws(() => validateNegative23EvidenceIntake(data));
  });
}

for (const [name, mutate] of [
  ["missing independent reviewer", (item) => { item.independentReviewer = null; }],
  ["self-review", (item) => { item.independentReviewer = item.executedBy; }],
  ["unverified API SHA", (item) => { item.actualServedApiSha = "1".repeat(40); }],
  ["unverified frontend SHA", (item) => { item.actualServedFrontendSha = "2".repeat(40); }],
  ["missing environment attestation", (item) => { item.environmentAttestationSha256 = null; }],
  ["invalid execution timestamp", (item) => { item.executedAt = "yesterday"; }],
  ["missing role", (item) => { item.actorRole = ""; }],
  ["missing synthetic fixture", (item) => { item.fixtureId = null; }],
  ["missing HTTP request trace", (item) => { item.artifacts = [syntheticEvidence("DB_SNAPSHOT"), syntheticEvidence("AUDIT_EVENT")]; }],
  ["missing database or audit proof", (item) => { item.artifacts = [syntheticEvidence("HTTP_TRACE"), syntheticEvidence("SCREENSHOT")]; }],
  ["bad evidence digest", (item) => { item.artifacts[0].sha256 = "invalid"; }],
  ["evidence containing real PHI", (item) => { item.artifacts[0].containsRealPhi = true; }],
  ["evidence containing actual payment secrets", (item) => { item.artifacts[1].containsRealPaymentSecrets = true; }],
  ["payment outside synthetic PSP", (item) => { item.pspLivePaymentExecuted = true; }],
  ["claimed UAT PASS in submitted packet", (item) => { item.clinicalUatResult = "PASS"; }],
]) {
  test("reject submitted synthetic evidence with " + name, () => {
    const data = fixture();
    const item = submitSyntheticExample(data);
    mutate(item);
    assert.throws(() => validateNegative23EvidenceIntake(data));
  });
}
