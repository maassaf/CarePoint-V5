import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Source-contract smoke only: this does not mount React or replace browser UAT.
const component = readFileSync(new URL("../components/ProviderGovernanceQueue.tsx", import.meta.url), "utf8");

test("governance cards and pager share the filtered effective page after result shrink", () => {
  assert.match(component, /const safePage\s*=\s*clampPage\(page,\s*filtered\.length,\s*pageSize\);/);
  assert.match(component, /paginateItems\(filtered,\s*safePage,\s*pageSize\)/);
  assert.match(component, /<AdminPagination\s+page=\{safePage\}\s+pageSize=\{pageSize\}\s+total=\{filtered\.length\}/);
  assert.doesNotMatch(component, /paginateItems\(filtered,\s*page,\s*pageSize\)/);
});

test("governance search preserves the query setter and resets to page one", () => {
  assert.match(component, /<input\s+value=\{query\}\s+onChange=\{\(event\)\s*=>\s*\{\s*setQuery\(event\.target\.value\);\s*setPage\(1\);\s*\}\}/);
});

test("governance review-state selection preserves its setter and resets to page one", () => {
  assert.match(component, /<select\s+value=\{state\}\s+onChange=\{\(event\)\s*=>\s*\{\s*setState\(event\.target\.value as OnboardingState \| "ALL"\);\s*setPage\(1\);\s*\}\}/);
});
