import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const here = new URL("./", import.meta.url);
const bytes = file => readFileSync(new URL(file, here));
const sha = raw => createHash("sha256").update(raw).digest("hex");
const receiptRaw = bytes("V4_OWNER_CHOICE_1B_2A_20261118.json");
const reportRaw = bytes("V4_DUAL_TARGET_EVIDENCE_PREFLIGHT_20261118.json");
const receipt = JSON.parse(receiptRaw);
const report = JSON.parse(reportRaw);

function requireEvidenceConstraints(x) {
  assert.equal(x.status, "ENGINEERING_OBSERVATIONS_ONLY_AWAITING_INDEPENDENT_REVIEW");
  assert.equal(x.canonicalDefinitionSha256,
    "49d44a1c8f47d00d474982b01c1829786ac68838ff36816d2ccc627e45c7fec6");
  assert.equal(x.decisionReference, "CAREPOINT-V4-OWNER-20261118-UAT-SCOPE-OPTION-A");
  assert.equal(x.observationalLimitations.vpsLocalOnly, true);
  assert.equal(x.observationalLimitations.independentExternalReachabilityVerified, false);
  assert.equal(x.observationalLimitations.independentTester, null);
  assert.equal(x.observationalLimitations.independentReviewer, null);
  assert.equal(x.observationalLimitations.clinicalUatPassAccepted, 0);
  assert.equal(x.observationalLimitations.siteRecordVerificationChanged, false);
  assert.equal(x.observationalLimitations.primaryReady, false);
}
function requireSixDomains(x) {
  const actual=x.environmentCheckBinding["UAT-0003"].publicHttps;
  const names=["apiv4","adminv4","patientv4","doctorv4","providerv4","transportproviderv4"];
  assert.deepEqual(Object.keys(actual),names);
  for (const name of names) {
    const c=actual[name];
    assert.equal(c.hostname, name+".167.86.92.207.nip.io");
    assert.equal(c.tlsVerified,true);
    assert.equal(c.remoteIp,"127.0.0.1");
    assert.ok(c.httpStatus>=200&&c.httpStatus<500);
  }
}
function requireHealthIdentities(x){
  const case1=x.environmentCheckBinding["UAT-0001"];
  for(const [key,shaExpected,port] of [
    ["publicApi","e8f29e5effe125c8304f76b2cb67858e4c8e0cdd",4400],
    ["selectedPrivateF3Api","f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e",18780],
  ]) {
    const c=case1[key];
    assert.equal(c.port,port);
    assert.equal(c.expectedSha,shaExpected);
    assert.equal(c.checks["/api/v1/health"].status,200);
    assert.equal(c.checks["/api/v1/health"].servedApiSha,shaExpected);
    assert.equal(c.checks["/api/v1/health/ready"].status,200);
    assert.match(c.checks["/api/v1/health/ready"].responseSha256,/^[0-9a-f]{64}$/);
  }
}

test("signed choice codes are 1-B and 2-A with no deployment authorization",()=>{
  assert.equal(receipt.schema,"carepoint-v4-owner-choice-1b-2a-v1");
  assert.deepEqual(receipt.choices,{publicAdminSecurity:"B",dualEnvironmentUat:"A"});
  assert.equal(receipt.publicAccessChangeAuthorized,false);
  assert.equal(receipt.productionPatchDeploymentAuthorized,false);
  assert.equal(receipt.acceptedClinicalUatPass,0);
  assert.equal(receipt.primaryReady,false);
});

test("owner receipt and engineering evidence have their exact immutable hashes",()=>{
  assert.equal(sha(receiptRaw),"13c86810ee31037bf0390f3058c347117e26d0005bd0e7b97d63f3e72fd5f7bc");
  assert.equal(sha(reportRaw),"5e4e845158f4fdfa8eab4a774f520ba4b52436f195d5fa86b2f6cfc5021387b9");
});

test("approved canonical definition is referenced but never mutated",()=>{
  requireEvidenceConstraints(report);
  assert.equal(receipt.previouslyApprovedCanonicalSha256,report.canonicalDefinitionSha256);
  assert.equal(receipt.sourceSha256.f3UatWorksheet,
    "eb9ef819a9348ea65afc4ca861d6250ac5a685861a87f39f15f4cf67b9a620fe");
});

test("two API runtime identities remain independent and exact",()=>{
  requireHealthIdentities(report);
  assert.notEqual(receipt.selectedPrivateF3ApiSha,receipt.publicV4ApiSha);
});

test("six HTTPS observations are locally TLS-valid only",()=>{
  requireSixDomains(report);
  assert.equal(report.observationalLimitations.independentExternalReachabilityVerified,false);
});

test("five private F3 applications respond without public TLS claim",()=>{
  const apps=report.environmentCheckBinding["UAT-0003"].selectedPrivateF3Frontends;
  assert.deepEqual(Object.keys(apps),["admin","patient","doctor","provider","transport"]);
  for(const c of Object.values(apps)){
    assert.equal(c.remoteIp,"127.0.0.1");
    assert.equal(c.tlsVerified,null);
    assert.ok(c.httpStatus>=200&&c.httpStatus<400);
  }
});

test("Next.js BUILD_ID is explicitly not a commit SHA",()=>{
  const b=report.environmentCheckBinding["UAT-0003"].selectedPrivateF3AdminBuildIdentity;
  assert.equal(b.isCommitIdentity,false);
  assert.match(b.buildIdSha256,/^[0-9a-f]{64}$/);
  assert.ok(b.buildId.length<101);
});

test("fabricating a clinical PASS fails the document validator",()=>{
  const altered=structuredClone(report);
  altered.observationalLimitations.clinicalUatPassAccepted=1;
  assert.throws(()=>requireEvidenceConstraints(altered));
});

test("substituting private runtime SHA for public evidence is rejected",()=>{
  const altered=structuredClone(report);
  altered.environmentCheckBinding["UAT-0001"].publicApi.checks["/api/v1/health"].servedApiSha=
    altered.environmentCheckBinding["UAT-0001"].selectedPrivateF3Api.expectedSha;
  assert.throws(()=>requireHealthIdentities(altered));
});

test("removing a required public HTTPS domain is rejected",()=>{
  const altered=structuredClone(report);
  delete altered.environmentCheckBinding["UAT-0003"].publicHttps.apiv4;
  assert.throws(()=>requireSixDomains(altered));
});
