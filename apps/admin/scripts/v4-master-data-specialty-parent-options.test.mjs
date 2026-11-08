import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

let select;
try {
  ({ selectEligibleSpecialtyParents: select } = await import("../lib/master-data-specialty-parent-options.mjs"));
} catch (error) {
  if (error.code !== "ERR_MODULE_NOT_FOUND") throw error;
}
const eligible = (rows, editedId) => {
  assert.equal(typeof select, "function", "specialty parent eligibility helper must exist");
  return select(rows, editedId);
};
const ids = rows => rows.map(row => row.id);

// Removing ancestry checks would offer self/descendants or corrupt branches.
test("create retains valid roots, inactive parents, siblings and original ordered objects", () => {
  const rows = Object.freeze([
    Object.freeze({ id: "child", parentId: "root", active: false }),
    Object.freeze({ id: "root", parentId: null }),
    Object.freeze({ id: "sibling", parentId: "root" }),
    Object.freeze({ id: "empty-root", parentId: "" }),
    Object.freeze({ id: "implicit-root" }),
  ]);
  const result = eligible(rows);
  assert.deepEqual(ids(result), ["child", "root", "sibling", "empty-root", "implicit-root"]);
  assert.notEqual(result, rows);
  result.forEach((row, index) => assert.equal(row, rows[index]));
});
test("edit excludes self and deep descendants but preserves ancestors and siblings", () => {
  const rows = [
    { id: "grandchild", parentId: "child" }, { id: "sibling", parentId: "root", active: false },
    { id: "child", parentId: "edited" }, { id: "edited", parentId: "root" }, { id: "root" },
  ];
  assert.deepEqual(ids(eligible(rows, "edited")), ["sibling", "root"]);
  assert.deepEqual(ids(eligible(rows, null)), ["grandchild", "sibling", "child", "edited", "root"]);
});
test("cycles and their descendants are excluded without hanging", () => {
  const rows = [
    { id: "a", parentId: "b" }, { id: "b", parentId: "a" },
    { id: "below", parentId: "a" }, { id: "self", parentId: "self" }, { id: "root" },
  ];
  assert.deepEqual(ids(eligible(rows)), ["root"]);
});
test("dangling ancestors and their descendants are excluded", () => {
  assert.deepEqual(ids(eligible([
    { id: "dangling", parentId: "absent" }, { id: "below", parentId: "dangling" }, { id: "root" },
  ])), ["root"]);
});
test("duplicate IDs invalidate every copy and descendants regardless of input order", () => {
  for (const rows of [
    [{ id: "dup" }, { id: "below", parentId: "dup" }, { id: "dup", parentId: "root" }, { id: "root" }],
    [{ id: "dup", parentId: "root" }, { id: "below", parentId: "dup" }, { id: "dup" }, { id: "root" }],
  ]) assert.deepEqual(ids(eligible(rows)), ["root"]);
});
test("malformed links and blank identities invalidate their branches without coercion", () => {
  const rows = [
    { id: "numeric", parentId: 0 }, { id: "false", parentId: false }, { id: "object", parentId: {} },
    { id: "array", parentId: [] }, { id: "blank-link", parentId: " " },
    { id: "below", parentId: "numeric" }, { id: " " }, { id: "" }, { id: "root" },
  ];
  assert.deepEqual(ids(eligible(rows)), ["root"]);
});
test("an absent edited ID still blocks chains pointing at that ID", () => {
  assert.deepEqual(ids(eligible([{ id: "child", parentId: "edited" }, { id: "root" }], "edited")), ["root"]);
});
test("long frozen ancestry is iterative and preserves full catalog in create mode", () => {
  const rows = Object.freeze(Array.from({ length: 12000 }, (_, i) =>
    Object.freeze({ id: String(i), parentId: i === 0 ? null : String(i - 1) })));
  assert.equal(eligible(rows).length, 12000);
  const result = eligible(rows, "2");
  assert.deepEqual(ids(result), ["0", "1"]);
  assert.equal(result[0], rows[0]);
});
test("empty catalogs have no eligible rows", () => {
  assert.deepEqual(eligible([], "edited"), []);
});

// This narrow boundary check supplements real graph behavior, not React UAT.
test("page wires eligibility, preserves invalid selection, warns accessibly and guards before request", async () => {
  const source = await readFile(new URL("../app/master-data/page.tsx", import.meta.url), "utf8");
  assert.match(source, /selectEligibleSpecialtyParents\(specialties, specialtyEdit\.id\)/);
  assert.match(source, /new Set\(specialtyParents\.map/);
  assert.match(source, /specialtyParentInvalid = Boolean\(specialtyEdit\.parentId && !specialtyParentIds\.has\(specialtyEdit\.parentId\)\)/);
  assert.match(source, /specialtyParentInvalid && <option[^>]*value=\{specialtyEdit\.parentId[^}]*\}[^>]*disabled/);
  assert.match(source, /<option value="">—<\/option>/);
  assert.match(source, /aria-invalid=\{specialtyParentInvalid \|\| undefined\}/);
  assert.match(source, /aria-describedby=\{specialtyParentInvalid \? "specialty-parent-error" : undefined\}/);
  assert.match(source, /id="specialty-parent-error"[^>]*>\{t\.parentInvalid\}/);
  const save = source.slice(source.indexOf("async function saveSpecialty()"), source.indexOf("async function saveCategory()"));
  assert.match(save, /if \(specialtyParentInvalid\) \{\s*document\.getElementById\("specialty-parent"\)\?\.focus\(\);\s*return;\s*\}/);
  assert.doesNotMatch(source, /setMessage\(t\.parentInvalid\)/, "Field validation must not leave stale global feedback after parent correction");
  assert.ok(save.indexOf("if (specialtyParentInvalid)") < save.indexOf("await request("));
  assert.equal((source.match(/parentInvalid:"[^"]+"/g) ?? []).length, 4);
  assert.doesNotMatch(source, /useEffect\([^]*?setSpecialtyEdit\([^]*?parentId:\s*(?:null|"")/);
});
