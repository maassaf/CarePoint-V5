import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { validateMatrix } from "./v4-negative-regression-matrix-contract.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const baseline = () => ({
  inventory: JSON.parse(read("docs/testing/v4-negative-regression-inventory.json")),
  matrix: read("docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md"),
  ledger: read("docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md"),
});
const row = (text, id) => text.split("\n").find((line) => line.startsWith("| " + id + " |"));
const reject = (change, pattern) => {
  const fixture = baseline();
  change(fixture);
  assert.throws(() => validateMatrix(fixture), pattern);
};

// Each named mutation below must be rejected by the real validator.
test("accepts authentic unexecuted baseline with 38 cases", () => {
  assert.equal(validateMatrix(baseline()).caseCount, 38);
});
test("rejects forged PASS on TR-NEG-01", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-01"), row(f.matrix, "TR-NEG-01").replace("BLOCKED_POLICY", "PASS"));
}, /TR-NEG-01.*state/));
test("rejects duplicate replacing deleted ID with unchanged count", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), row(f.matrix, "TR-NEG-06"));
}, /TR-NEG-06.*duplicate/));
test("rejects missing ID", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "PAT-NEG-07"), "");
}, /PAT-NEG-07.*missing/));
test("rejects unknown same-count replacement", () => reject((f) => {
  f.matrix = f.matrix.replace("PAT-NEG-07 |", "PAT-NEG-99 |");
}, /PAT-NEG-99.*unknown/));
test("rejects policy state downgrade even with approval prose", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-01"), row(f.matrix, "TR-NEG-01").replace("BLOCKED_POLICY", "NOT_RUN")) + "\nPolicy approved by everyone.";
}, /TR-NEG-01.*BLOCKED_POLICY/));
test("rejects requiresPolicy manifest downgrade", () => reject((f) => {
  f.inventory.cases.find((c) => c.id === "TR-NEG-01").requiresPolicy = false;
}, /TR-NEG-01.*requiresPolicy/));
test("rejects malformed table header", () => reject((f) => {
  f.matrix = f.matrix.replace("| Case | Synthetic fixture/action | Proposed assertion | State |", "| ID | Synthetic fixture/action | Proposed assertion | State |");
}, /line \d+.*header/));
test("rejects missing cell", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), "| TR-NEG-02 | fixture | NOT_RUN |");
}, /line \d+.*four/));
test("rejects empty assertion", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), "| TR-NEG-02 | fixture |   | NOT_RUN |");
}, /TR-NEG-02.*empty/));
test("rejects malformed recognized heading", () => reject((f) => {
  f.matrix = f.matrix.replace("## Transport patient disclosure \u2014", "## Transport patient disclosure typo \u2014");
}, /line \d+.*section/));
test("rejects duplicate recognized section", () => reject((f) => {
  f.matrix += "\n" + f.matrix.split("\n").find((l) => l.startsWith("## Transport patient"));
}, /line \d+.*duplicate section/));
test("rejects case row outside recognized sections", () => reject((f) => {
  f.matrix += "\n" + row(f.matrix, "TR-NEG-02");
}, /line \d+.*outside/));
test("rejects wrong case family section", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), row(f.matrix, "PAT-NEG-07"));
}, /PAT-NEG-07.*section/));
test("rejects unsupported missing outer delimiter", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), row(f.matrix, "TR-NEG-02").slice(2));
}, /line \d+.*delimiter/));
test("rejects malformed table separator", () => reject((f) => {
  f.matrix = f.matrix.replace("| --- | --- | --- | --- |", "| --- | --- | --- |");
}, /line \d+.*separator/));
for (const state of ["not_run", "FAIL", "BLOCKED"]) {
  test("rejects invalid state " + state, () => reject((f) => {
    f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), row(f.matrix, "TR-NEG-02").replace("NOT_RUN", state));
  }, /TR-NEG-02.*state/));
}
test("rejects wrong ledger total", () => reject((f) => {
  f.ledger = f.ledger.replace("defines **38 unexecuted**", "defines **37 unexecuted**");
}, /ledger.*38/));
test("rejects missing ledger anchor", () => reject((f) => {
  f.ledger = f.ledger.replace("defines **38 unexecuted**", "lists 38 cases");
}, /ledger.*single/));
test("rejects repeated ledger anchor", () => reject((f) => {
  f.ledger += "\ndefines **38 unexecuted**";
}, /ledger.*single/));
test("rejects duplicate inventory ID", () => reject((f) => {
  f.inventory.cases.push({ ...f.inventory.cases[0] });
}, /TR-NEG-01.*duplicate inventory/));
test("rejects invalid inventory schema", () => reject((f) => {
  f.inventory.schemaVersion = 2;
}, /schemaVersion/));
test("rejects inventory v1 coordinated deletion", () => reject((f) => {
  f.inventory.cases = f.inventory.cases.filter((c) => c.id !== "TR-NEG-02");
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), "");
  f.ledger = f.ledger.replace("38 unexecuted", "37 unexecuted");
}, /TR-NEG-02.*inventory/));
test("accepts CRLF, reordered rows and PASS in prose", () => {
  const f = baseline();
  const a = row(f.matrix, "TR-NEG-01"), b = row(f.matrix, "TR-NEG-02");
  f.matrix = f.matrix.replace(a, "__ROW__").replace(b, a).replace("__ROW__", b);
  f.matrix = (f.matrix + "\nBenign PASS prose; TR-NEG-02 remains unexecuted.\n").replaceAll("\n", "\r\n");
  f.ledger = f.ledger.replaceAll("\n", "\r\n");
  assert.equal(validateMatrix(f).caseCount, 38);
});
test("accepts forward inventory extension synchronized across three artifacts", () => {
  const f = baseline();
  f.inventory.inventoryVersion = 2;
  f.inventory.cases.push({ id: "TR-NEG-07", requiresPolicy: false });
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-02"), row(f.matrix, "TR-NEG-02") + "\n| TR-NEG-07 | Synthetic future fixture. | Future invariant. | NOT_RUN |");
  f.ledger = f.ledger.replace("38 unexecuted", "39 unexecuted");
  assert.equal(validateMatrix(f).caseCount, 39);
});
test("CLI communicates spec-only success", () => {
  const result = spawnSync(process.execPath, [new URL("./v4-negative-regression-matrix-contract.mjs", import.meta.url).pathname], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SPEC_CONTRACT_PASS.*humanUatExecuted=false.*productionAcceptance=false/);
});

for (const version of [1, 2]) {
  test("rejects coordinated policy flag and state downgrade v" + version, () => reject((f) => {
    f.inventory.inventoryVersion = version;
    f.inventory.cases.find((c) => c.id === "TR-NEG-01").requiresPolicy = false;
    f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-01"), row(f.matrix, "TR-NEG-01").replace("BLOCKED_POLICY", "NOT_RUN"));
  }, /TR-NEG-01.*requiresPolicy/));
  test("rejects all fifteen coordinated policy downgrades v" + version, () => reject((f) => {
    f.inventory.inventoryVersion = version;
    for (const entry of f.inventory.cases) entry.requiresPolicy = false;
    f.matrix = f.matrix.replaceAll("BLOCKED_POLICY |", "NOT_RUN |");
  }, /TR-NEG-01.*requiresPolicy/));
}
test("rejects removal of initial policy case in future inventory", () => reject((f) => {
  f.inventory.inventoryVersion = 2;
  f.inventory.cases = f.inventory.cases.filter((c) => c.id !== "TR-NEG-01");
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-01") + "\n", "");
  f.ledger = f.ledger.replace("38 unexecuted", "37 unexecuted");
}, /TR-NEG-01.*requiresPolicy/));
for (const [kind, open, close] of [
  ["HTML comment", "<!--", "-->"],
  ["backtick fence", "```markdown", "```"],
  ["tilde fence", "~~~markdown", "~~~"],
  ["hidden HTML", "<div hidden>", "</div>"],
]) {
  test("rejects matrix hidden in " + kind, () => reject((f) => {
    f.matrix = open + "\n" + f.matrix + "\n" + close;
  }, /matrix.*line \d+.*nonrendered/));
  test("rejects hidden ledger anchor in " + kind, () => reject((f) => {
    f.ledger = f.ledger.replace("defines **38 unexecuted**", "  defines **37 unexecuted**");
    f.ledger += "\n" + open + "\ndefines **38 unexecuted**\n" + close;
  }, /ledger.*line \d+.*nonrendered/));
}
test("accepts legitimate two-space ledger anchor indentation", () => {
  const f = baseline();
  f.ledger = f.ledger.replace("defines **38 unexecuted**", "  defines **38 unexecuted**");
  assert.equal(validateMatrix(f).caseCount, 38);
});
test("rejects wrong visible indented ledger count", () => reject((f) => {
  f.ledger = f.ledger.replace("defines **38 unexecuted**", "  defines **37 unexecuted**");
}, /ledger.*38/));
test("rejects four-space code-indented matrix", () => reject((f) => {
  f.matrix = f.matrix.split("\n").map((line) => "    " + line).join("\n");
}, /matrix.*line \d+.*nonrendered/));
test("rejects four-space code-indented ledger anchor", () => reject((f) => {
  f.ledger = f.ledger.replace("defines **38 unexecuted**", "    defines **38 unexecuted**");
}, /ledger.*line \d+.*nonrendered/));

const initialPolicyIds = [
  "TR-NEG-01", "TR-NEG-03", "TR-NEG-04", "TR-NEG-05",
  "PAT-NEG-01", "PAT-NEG-02", "PAT-NEG-06",
  "FIN-NEG-01", "FIN-NEG-02", "FIN-NEG-03", "FIN-NEG-04",
  "FIN-NEG-08", "FIN-NEG-09", "FIN-NEG-13", "FIN-NEG-14",
];
for (const version of [1, 2]) for (const id of initialPolicyIds) {
  test("preserves pinned policy " + id + " v" + version, () => reject((f) => {
    f.inventory.inventoryVersion = version;
    f.inventory.cases.find((c) => c.id === id).requiresPolicy = false;
    f.matrix = f.matrix.replace(row(f.matrix, id), row(f.matrix, id).replace("BLOCKED_POLICY", "NOT_RUN"));
  }, new RegExp(id + ".*requiresPolicy")));
}

test("rejects unclosed multiline hidden HTML matrix", () => reject((f) => {
  f.matrix = "<div\nhidden>\n" + f.matrix;
}, /matrix.*line \d+.*nonrendered/));
test("rejects mixed-space-tab code-indented matrix", () => reject((f) => {
  f.matrix = f.matrix.split("\n").map((line) => " \t" + line).join("\n");
}, /matrix.*line \d+.*nonrendered/));

for (const [kind, open, close] of [
  ["processing instruction", "<?hidden", "?>"],
  ["CDATA", "<![CDATA[", "]]>"],
  ["HTML declaration", "<!HIDDEN", ">"],
]) {
  test("rejects matrix hidden in " + kind, () => reject((f) => {
    f.matrix = open + "\n" + f.matrix + "\n" + close;
  }, /matrix.*line \d+.*nonrendered/));
  test("rejects ledger anchor hidden in " + kind, () => reject((f) => {
    f.ledger = open + "\n" + f.ledger + "\n" + close;
  }, /ledger.*line \d+.*nonrendered/));
}
test("accepts ordinary prose and inline email autolink", () => {
  const f = baseline();
  f.matrix += "\nContact <netctc@gmail.com>; ordinary PASS prose is not execution.\n";
  f.ledger += "\nContact <netctc@gmail.com>; all cases remain unexecuted.\n";
  assert.equal(validateMatrix(f).caseCount, 38);
});

// Catches a missing, skipped, misordered or wrong-command pre-install gate.
// Exercise the actual configured CLI as well as its node-build placement.
test("node-build runs the spec-only gate immediately after branch policy and before npm ci", () => {
  const workflow = read(".github/workflows/v4-test.yml").replaceAll("\r\n", "\n");
  const nodeBuild = workflow.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|(?![\s\S]))/m)?.[1];
  assert.ok(nodeBuild, "node-build job must exist");
  const steps = nodeBuild.split(/^      - /m).slice(1);
  const gateIndex = steps.findIndex((step) => step.startsWith("name: Verify negative regression specification integrity\n"));
  assert.ok(gateIndex >= 0, "node-build must include the negative regression specification gate");
  assert.match(steps[gateIndex - 1] ?? "", /^name: Verify V4 PR branch policy\n        run: node \.ci\/v4-test-pr-branch-contract\.mjs\s*$/);
  assert.doesNotMatch(nodeBuild, /^    (?:if|continue-on-error):/m);
  assert.match(steps[gateIndex + 1] ?? "", /^name: Verify ADM-02 status-only unit updates\n        run: node \.ci\/v4-adm02-unit-status-contract\.mjs\s*$/);
  assert.match(steps[gateIndex + 2] ?? "", /^name: Verify unverified refund status fail-closed policy\n        run: node --test services\/api\/scripts\/finance-refund-reconciliation-policy-smoke\.mjs\s*$/);
  assert.match(steps[gateIndex + 3] ?? "", /^run: npm ci\s*$/);
  const gate = steps[gateIndex];
  assert.match(gate, /^name: Verify negative regression specification integrity\n        run: node \.ci\/v4-negative-regression-matrix-contract\.mjs\s*$/);
  const [, command, script] = gate.match(/run: (node) (\S+)/);
  assert.equal(command, "node");
  const result = spawnSync(process.execPath, [script], {
    cwd: new URL("../", import.meta.url),
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /SPEC_CONTRACT_PASS/);
  assert.match(result.stdout, /humanUatExecuted=false/);
  assert.match(result.stdout, /productionAcceptance=false/);
});

test("rejects escaped pipe hiding the fourth rendered case cell", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "TR-NEG-01"), String.raw`| TR-NEG-01 | fixture\| assertion | BLOCKED_POLICY |`);
}, /line \d+.*escaped pipe/));
for (const styledId of [
  "`TR-NEG-01`", "**TR-NEG-01**", "_TR-NEG-01_", "~~TR-NEG-01~~",
  "[TR-NEG-01](#transport)", "**`TR-NEG-01`**",
]) {
  test("rejects wrapped case ID outside sections: " + styledId, () => reject((f) => {
    f.matrix += "\n## Other cases\n\n| Case | Synthetic fixture/action | Required assertion | State |\n| --- | --- | --- | --- |\n| " + styledId + " | fixture | assertion | PASS |\n";
  }, /line \d+.*outside recognized section/));
}
test("rejects wrapped case row in wrong recognized section", () => reject((f) => {
  f.matrix = f.matrix.replace(row(f.matrix, "PAT-NEG-01"), "| `TR-NEG-01` | fixture | assertion | PASS |");
}, /line \d+.*TR-NEG-01.*malformed case ID/));
test("permits Markdown-wrapped case IDs in ordinary prose", () => {
  const f = baseline();
  f.matrix += "\n## Other notes\n\n`TR-NEG-01` and **PAT-NEG-01** remain unexecuted; PASS is prose only.\n";
  assert.equal(validateMatrix(f).caseCount, 38);
});
