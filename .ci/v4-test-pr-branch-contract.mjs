import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(
  new URL("../.github/workflows/v4-test.yml", import.meta.url),
  "utf8",
);

const pullRequest = workflow.match(
  /^  pull_request:\s*\n    branches:\s*\[([^\]]+)\]/m,
);
assert.ok(pullRequest, "V4 pull_request branch list must exist");
const branches = pullRequest[1].split(",").map((branch) => branch.trim());
assert.ok(branches.includes("main"), "V4 PR gate must include main");
assert.ok(branches.includes("desarrollo"), "V4 PR gate must include desarrollo");
assert.match(workflow, /run: node \.ci\/v4-test-pr-branch-contract\.mjs/);

console.log("CarePoint V4 PR branch policy contract passed");
