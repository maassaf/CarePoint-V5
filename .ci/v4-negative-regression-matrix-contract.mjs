import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Deliberately narrow Markdown grammar: full headings, one four-cell pipe
// table per section, no escaped/internal pipes or multiline case cells.
const sections = new Map([
  ["## Transport patient disclosure \u2014 `SEC-01` (provisional P0)", "TR"],
  ["## Patient context and questionnaires \u2014 `SEC-02`, `SEC-06`, `SEC-07`", "PAT"],
  ["## Clinical metric units \u2014 `ADM-02` and residual activation path", "ADM"],
  ["## Refund durability and financial consistency \u2014 `FIN-01` and adjacent gaps", "FIN"],
]);
// These policy requirements survive inventory version bumps. Only a separately
// approved transition schema may remove one; manifest edits cannot authorize it.
const initialPolicy = new Set([
  "TR-NEG-01", "TR-NEG-03", "TR-NEG-04", "TR-NEG-05",
  "PAT-NEG-01", "PAT-NEG-02", "PAT-NEG-06",
  "FIN-NEG-01", "FIN-NEG-02", "FIN-NEG-03", "FIN-NEG-04",
  "FIN-NEG-08", "FIN-NEG-09", "FIN-NEG-13", "FIN-NEG-14",
]);
const idPattern = /^(TR|PAT|ADM|FIN)-NEG-[0-9]{2}$/;
const fail = (message) => { throw new Error(message); };

function inventoryCases(inventory) {
  if (!inventory || inventory.schemaVersion !== 1) fail("inventory schemaVersion must be 1");
  if (!Number.isSafeInteger(inventory.inventoryVersion) || inventory.inventoryVersion < 1) {
    fail("inventoryVersion must be a positive integer");
  }
  if (!Array.isArray(inventory.cases) || !inventory.cases.length) fail("inventory cases must be nonempty");
  const expected = new Map();
  for (const entry of inventory.cases) {
    if (!entry || !idPattern.test(entry.id) || typeof entry.requiresPolicy !== "boolean") {
      fail("inventory case requires a valid ID and boolean requiresPolicy");
    }
    if (expected.has(entry.id)) fail(entry.id + " duplicate inventory ID");
    expected.set(entry.id, entry.requiresPolicy);
  }
  for (const id of initialPolicy) {
    if (expected.get(id) !== true) fail(id + " requiresPolicy must remain true; approval transitions are not supported");
  }
  // Version 1 is the approved initial inventory. Changed membership requires
  // an intentional version bump; future versions still derive totals from data.
  if (inventory.inventoryVersion === 1) {
    const initial = new Set();
    for (const [family, count] of [["TR", 6], ["PAT", 7], ["ADM", 11], ["FIN", 14]]) {
      for (let n = 1; n <= count; n++) initial.add(family + "-NEG-" + String(n).padStart(2, "0"));
    }
    for (const id of initial) if (!expected.has(id)) fail(id + " missing from inventory version 1");
    for (const id of expected.keys()) if (!initial.has(id)) fail(id + " unknown in inventory version 1");
  }
  return expected;
}

// Fail closed rather than pretending to be a complete Markdown renderer.
// These source documents permit neither comments/raw HTML nor fenced blocks.
// Structural lines indented as code are also not visible specification rows.
function requireVisibleMarkdown(text, document) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // <! also covers declarations/CDATA; <? covers processing instructions.
    const hiddenMarkup = /<[!?]|-->|<\/?[A-Za-z][A-Za-z0-9-]*(?=[\s/>]|$)/.test(line);
    const fence = /^\s*(?:`{3,}|~{3,})/.test(line);
    const indentedStructure = /^(?: {4}| {0,3}\t)[ \t]*(?:#{1,6}\s|\||defines\s+\*\*)/.test(line);
    if (hiddenMarkup || fence || indentedStructure) {
      fail(document + " line " + (i + 1) + " nonrendered Markdown content is unsupported");
    }
  }
}

export function validateMatrix({ inventory, matrix, ledger }) {
  requireVisibleMarkdown(matrix, "matrix");
  requireVisibleMarkdown(ledger, "ledger");
  const expected = inventoryCases(inventory);
  const seen = new Set(), visited = new Set();
  let family = null, phase = "outside";
  const lines = matrix.split(/\r?\n/);
  function cells(line, number, kind) {
    if (!line.startsWith("|") || !line.endsWith("|")) fail("line " + number + " unsupported row delimiter");
    if (line.includes("\\|")) fail("line " + number + " escaped pipe is unsupported in structural rows");
    const values = line.slice(1, -1).split("|").map((cell) => cell.trim());
    if (values.length !== 4) fail("line " + number + " " + kind + " requires four columns");
    return values;
  }
  function finish(number) {
    if (family && phase !== "done" && phase !== "rows") fail("line " + number + " incomplete section table " + family);
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim(), number = i + 1;
    if (/^#{1,6}\s/.test(line)) {
      finish(number);
      family = sections.get(line) ?? null;
      phase = family ? "header" : "outside";
      if (family) {
        if (visited.has(family)) fail("line " + number + " duplicate section " + family);
        visited.add(family);
      } else if (/Transport patient disclosure|Patient context and questionnaires|Clinical metric units|Refund durability and financial consistency/.test(line)) {
        fail("line " + number + " malformed section heading");
      }
      continue;
    }
    // Inspect only the first pipe-delimited cell, not ordinary prose mentions.
    // Wrappers must not hide an extra case row outside its authorized section.
    const firstCell = line.replace(/^\|\s*/, "").split("|", 1)[0];
    const unwrapped = firstCell.replace(/[`*_~\[\]\\!]/g, "").trim();
    const caseLike = line.includes("|") && /^[A-Z]+-NEG-[^\s|]+/.test(unwrapped);
    if (caseLike && !family) fail("line " + number + " case row outside recognized section");
    if (!family) continue;
    if (phase === "header") {
      if (!line.startsWith("|") && !caseLike) continue;
      const header = cells(line, number, "header");
      if (header[0] !== "Case" || header[1] !== "Synthetic fixture/action" ||
          !["Proposed assertion", "Required assertion"].includes(header[2]) || header[3] !== "State") {
        fail("line " + number + " malformed case table header");
      }
      phase = "separator";
      continue;
    }
    if (phase === "separator") {
      const separator = cells(line, number, "separator");
      if (!separator.every((value) => /^:?-{3,}:?$/.test(value))) fail("line " + number + " malformed separator");
      phase = "rows";
      continue;
    }
    if (phase === "rows" && !line.startsWith("|") && !caseLike) {
      phase = "done";
      continue;
    }
    if (!line.startsWith("|") && !caseLike) continue;
    if (phase !== "rows") fail("line " + number + " case/table row outside contiguous case table");
    const [id, fixture, assertion, state] = cells(line, number, "case row");
    const context = "line " + number + " " + id;
    if (!idPattern.test(id)) fail(context + " malformed case ID");
    if (!id.startsWith(family + "-")) fail(context + " wrong section");
    if (!expected.has(id)) fail(context + " unknown ID");
    if (seen.has(id)) fail(context + " duplicate case ID");
    if (!fixture || !assertion || !state) fail(context + " empty case cell");
    if (!["NOT_RUN", "BLOCKED_POLICY"].includes(state)) fail(context + " invalid state " + state);
    if (expected.get(id) && state !== "BLOCKED_POLICY") fail(context + " requires BLOCKED_POLICY; approval transitions are not supported");
    if (!expected.get(id) && state === "BLOCKED_POLICY") fail(context + " requiresPolicy manifest mismatch");
    seen.add(id);
  }
  finish(lines.length);
  for (const section of sections.values()) if (!visited.has(section)) fail(section + " missing section");
  for (const id of expected.keys()) if (!seen.has(id)) fail(id + " missing matrix case");
  const anchors = [...ledger.matchAll(/^ {0,3}defines \*\*(\d+) unexecuted\*\*/gm)];
  if (anchors.length !== 1) fail("ledger must contain a single anchored unexecuted total");
  if (Number(anchors[0][1]) !== expected.size) fail("ledger total must equal inventory " + expected.size);
  return { caseCount: seen.size, humanUatExecuted: false, productionAcceptance: false };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
    const result = validateMatrix({
      inventory: JSON.parse(read("docs/testing/v4-negative-regression-inventory.json")),
      matrix: read("docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md"),
      ledger: read("docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md"),
    });
    console.log("SPEC_CONTRACT_PASS cases=" + result.caseCount + " humanUatExecuted=false productionAcceptance=false");
  } catch (error) {
    console.error("SPEC_CONTRACT_ERROR: " + error.message);
    process.exitCode = 1;
  }
}
