import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

// Dependency-free source/model checks, not mounted React or browser UAT.
// Reverting the credential gate loses REQUEST_CHANGES actions; widening the
// credential/approval guards, removing working disable or note validation fails.
const source = readFileSync(new URL("../components/ProviderGovernanceQueue.tsx", import.meta.url), "utf8");
function capture(pattern) {
  const match = source.match(pattern);
  assert.ok(match, "expected source boundary must exist");
  return match[1];
}
const credentialArea = capture(/<span className=\{styles\.credentialActions\}>([\s\S]*?)<\/span>\s*<\/div>;/);
const gate = credentialArea.match(/\{([^{}]+)\?\s*<>/)[1];
const evaluate = (expression, scope) => runInNewContext(expression, scope);

test("pending credential actions survive the first rejection without enabling terminal cases", () => {
  for (const [state, credentialState, want] of [
    ["PENDING_REVIEW", "PENDING", true],
    ["REQUEST_CHANGES", "PENDING", true],
    ["PENDING_REVIEW", "VERIFIED", false],
    ["PENDING_REVIEW", "REJECTED", false],
    ["REQUEST_CHANGES", "VERIFIED", false],
    ["REQUEST_CHANGES", "REJECTED", false],
    ["DRAFT", "PENDING", false],
    ["APPROVED", "PENDING", false],
    ["REJECTED", "PENDING", false],
  ]) {
    assert.equal(evaluate(gate, { row: { state }, credential: { state: credentialState } }), want, state + "/" + credentialState);
  }
  for (const action of ["credential-verify", "credential-reject"]) {
    assert.ok(credentialArea.includes('act(row, "' + action + '", credential.id)'), action + " stays attached to the credential");
  }
});

test("both credential buttons remain disabled while any action works", () => {
  const buttons = [...credentialArea.matchAll(/<button\b([^>]*(?:=>[^>]*)?)>/g)];
  assert.equal(buttons.length, 2);
  for (const button of buttons) {
    const disabled = button[1].match(/disabled=\{([^}]+)\}/)[1];
    for (const [working, want] of [["", false], ["case:credential", true]]) {
      assert.equal(evaluate(disabled, { working }), want);
    }
  }
});

test("whole-case approval remains pending-review only with no pending credentials", () => {
  const approval = capture(/\{([^{}\n]+) && <button className=\{styles\.approve\}/);
  const disabled = capture(/<button className=\{styles\.approve\} disabled=\{([^}]+)\}/);
  for (const [state, want] of [["PENDING_REVIEW", true], ["REQUEST_CHANGES", false], ["DRAFT", false], ["APPROVED", false], ["REJECTED", false]]) {
    assert.equal(evaluate(approval, { row: { state } }), want);
  }
  for (const [working, pendingCredentials, want] of [["", 0, false], ["", 1, true], ["case:credential", 0, true]]) {
    assert.equal(evaluate(disabled, { working, pendingCredentials }), want);
  }
});

const actBody = capture(/async function act\(row: Onboarding, action: GovernanceAction, credentialId\?: string\) \{([\s\S]*?)\n  \}\n\n  if \(loading\)/);
function harness(note, responseOk = false) {
  const state = { notes: { case: note }, error: "", expanded: null, working: "", calls: [], loads: 0 };
  const context = {
    lifecycleGeneration: { current: 0 }, notes: state.notes, copy: { noteRequired: "required", actionFailed: "failed" },
    setError: value => { state.error = value; },
    setExpanded: value => { state.expanded = value; },
    setWorking: value => { state.working = value; },
    setNotes: update => { state.notes = update(state.notes); },
    load: async () => { state.loads++; },
    fetch: async (url, options) => {
      state.calls.push({ url, body: JSON.parse(options.body) });
      return { ok: responseOk, status: responseOk ? 200 : 500, json: async () => ({}) };
    },
    messageOf: (_, fallback) => fallback,
  };
  return { state, act: runInNewContext("(async function(row, action, credentialId) {" + actBody + "})", context) };
}

test("blank rejection notes block submission and preserve draft", async () => {
  const { state, act } = harness("   ");
  await act({ id: "case" }, "credential-reject", "credential");
  assert.equal(state.calls.length, 0);
  assert.equal(state.error, "required");
  assert.equal(state.expanded, "case");
  assert.equal(state.notes.case, "   ");
});

test("failed rejection preserves note; successful rejection sends trimmed note and clears it", async () => {
  for (const ok of [false, true]) {
    const { state, act } = harness("  correct evidence  ", ok);
    await act({ id: "case" }, "credential-reject", "credential");
    assert.equal(state.calls.length, 1);
    assert.equal(state.calls[0].body.action, "credential-reject");
    assert.equal(state.calls[0].body.credentialId, "credential");
    assert.equal(state.calls[0].body.note, "correct evidence");
    assert.equal(state.notes.case, ok ? "" : "  correct evidence  ");
    assert.equal(state.loads, ok ? 1 : 0);
    assert.equal(state.working, "");
    assert.equal(state.expanded, "case");
  }
});
