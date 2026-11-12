import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

const policyUrl = new URL("../src/modules/billing/refund-status-reconciliation-policy.mjs", import.meta.url);

async function decisionForInput(input) {
  assert.ok(existsSync(policyUrl), "provider-neutral refund status policy must exist");
  const { decideUnverifiedRefundStatus } = await import(policyUrl.href);
  return decideUnverifiedRefundStatus(input);
}

async function decisionFor(persistedLocalStatus, metadata) {
  return decisionForInput({ persistedLocalStatus, metadata });
}

function assertNoReleaseDirective(decision, escalation = "VERIFY_PROVIDER") {
  assert.deepEqual(decision, {
    transition: "NONE",
    effectiveStatus: "PENDING",
    reservationDirective: "DO_NOT_RELEASE",
    escalation,
  });
}

test("unverified SUCCEEDED metadata does not authorize a financial transition", async () => {
  assertNoReleaseDirective(await decisionFor("PENDING", {
    status: "SUCCEEDED", reference: "psp-ref-1", amountMinor: 4000,
    currency: "SAR", authenticated: true,
  }));
});

test("unverified FAILED metadata produces a do-not-release directive", async () => {
  assertNoReleaseDirective(await decisionFor("PENDING", {
    status: "FAILED", terminal: true, gatewayRefundRef: "psp-ref-1",
  }));
});

test("unknown, not-found, timeout, pending and absent observations emit no-release directives", async () => {
  for (const metadata of [
    { status: "NOT_FOUND" },
    { status: "INDETERMINATE" },
    { status: "PENDING" },
    { timeout: true },
    null,
    undefined,
  ]) {
    assertNoReleaseDirective(await decisionFor("PENDING", metadata));
  }
});

test("claimed proof flags in unverified metadata do not authorize a transition", async () => {
  assertNoReleaseDirective(await decisionFor("PENDING", {
    status: "SUCCEEDED",
    verified: true,
    authoritative: true,
    signed: true,
    source: "PROVIDER_STATUS_LOOKUP",
    evidence: { verified: true },
  }));
});

test("decision preserves a trusted persisted terminal status despite conflicting metadata", async () => {
  assert.deepEqual(await decisionFor("SUCCEEDED", { status: "FAILED" }), {
    transition: "NONE",
    effectiveStatus: "SUCCEEDED",
    reservationDirective: "NO_CHANGE",
    escalation: "NONE",
  });
  assert.deepEqual(await decisionFor("FAILED", { status: "SUCCEEDED" }), {
    transition: "NONE",
    effectiveStatus: "FAILED",
    reservationDirective: "NO_CHANGE",
    escalation: "NONE",
  });
});

test("invalid or missing persisted status fails closed with manual-review directive", async () => {
  assertNoReleaseDirective(await decisionFor("UNKNOWN", { status: "SUCCEEDED" }), "MANUAL_REVIEW");
  assertNoReleaseDirective(await decisionFor(undefined, { status: "FAILED" }), "MANUAL_REVIEW");
});

test("untrusted metadata is never inspected or coerced by the decision function", async () => {
  const hostileMetadata = new Proxy({}, {
    get() { throw new Error("metadata was trusted"); },
    ownKeys() { throw new Error("metadata was enumerated"); },
  });
  assertNoReleaseDirective(await decisionFor("PENDING", hostileMetadata));
});

test("metadata-as-input shapes are rejected instead of treated as persisted status", async () => {
  assertNoReleaseDirective(await decisionForInput({ status: "SUCCEEDED", localStatus: "SUCCEEDED" }), "MANUAL_REVIEW");
  assertNoReleaseDirective(await decisionForInput({
    persistedLocalStatus: "SUCCEEDED", status: "SUCCEEDED", providerReference: "psp-ref-1",
  }), "MANUAL_REVIEW");
});
