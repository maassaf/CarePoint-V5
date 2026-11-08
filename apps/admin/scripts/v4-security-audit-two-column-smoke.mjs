import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../components/SecurityOperations.module.css", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/SecurityOperations.tsx", import.meta.url), "utf8");

test("security audit stream renders two records per desktop row", () => {
  assert.match(css, /\.eventList\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test("security audit stream remains one column on narrower viewports", () => {
  assert.match(css, /@media\(max-width:1100px\)[\s\S]*?\.eventList\{grid-template-columns:1fr\}/);
});

test("security queues keep exactly ten entries per page", () => {
  assert.match(component, /const pageSize=10;/);
  assert.match(component, /paginateItems\(filteredEvents,[^,]+,pageSize\)/);
  assert.match(component, /paginateItems\(workspace\.queues\.sessions,sessionPage,pageSize\)/);
});

test("security audit event cards and pager use the filtered effective page", () => {
  assert.match(component, /const safeEventPage=clampPage\(eventPage,filteredEvents\.length,pageSize\);/);
  assert.match(component, /paginateItems\(filteredEvents,safeEventPage,pageSize\)/);
  assert.match(component, /<AdminPagination page=\{safeEventPage\} pageSize=\{pageSize\} total=\{filteredEvents\.length\} onPageChange=\{setEventPage\}\/>/);
  assert.doesNotMatch(component, /paginateItems\(filteredEvents,eventPage,pageSize\)/);
});

test("audit and locked-account panels use full workspace width", () => {
  // The former twoColumn wrapper constrained audit to 60% of the page.
  assert.doesNotMatch(component, /<section className=\{styles\.twoColumn\}>/);
  assert.equal((component.match(/<section className=\{styles\.panel\}>/g) ?? []).length, 3);
});
