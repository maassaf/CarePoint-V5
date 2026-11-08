// Source-only contract guard; does not execute React, fetch, or DOM behavior.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/master-data/page.tsx", import.meta.url), "utf8");
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source boundaries: ${start} / ${end}`);
  return source.slice(from, to);
}

const specialty = section("  async function saveSpecialty(", "  async function saveCategory(");
const category = section("  async function saveCategory(", "  async function toggleActive(");
for (const [name, handler] of [["saveSpecialty", specialty], ["saveCategory", category]]) {
  assert.doesNotMatch(handler, /setMessage\(t\.saved\)/,
    `${name}: pre-setting Saved is cleared by load and must not mask refresh failures`);
  assert.match(handler, /await load\(t\.saved\);\s*\} catch \(error\) \{\s*if \(mounted.current && owner === lifecycle.current\) setMessage\(String\(error\)\);\s*\} finally \{/,
    `${name}: refresh owns success feedback and mutation errors remain visible`);
  const requestIndex = handler.indexOf("await request(");
  const refreshIndex = handler.indexOf("await load(t.saved)");
  assert.ok(requestIndex >= 0, `${name}: mutation request must exist before checking refresh order`);
  assert.ok(refreshIndex >= 0, `${name}: success refresh must exist before checking mutation order`);
  assert.ok(requestIndex < refreshIndex,
    `${name}: mutation must precede refresh`);
}

const load = section("  async function load(", "  useEffect(");
assert.match(load, /async function load\(successMessage = ""\)\s*\{/,
  "Default refresh must not request success feedback");
assert.match(load, /setBusy\(true\);\s*setMessage\(""\);\s*try\s*\{/,
  "Every refresh must clear stale feedback before fetching");
assert.match(load, /try\s*\{\s*const \[s, c\] = await Promise\.all\(\[\s*request\("\/api\/admin\/master-data\/specialties"\),\s*request\("\/api\/admin\/master-data\/provider-categories"\),\s*\]\);\s*if \(generation !== loadGeneration\.current\) return;\s*const validatedSpecialties = parseMasterDataCatalogList<Specialty>\(s, "specialties"\);\s*const validatedCategories = parseMasterDataCatalogList<ProviderCategory>\(c, "provider-categories"\);\s*setSpecialties\(validatedSpecialties\);\s*setCategories\(validatedCategories\);\s*if \(successMessage\) setMessage\(successMessage\);\s*\} catch \(error\) \{\s*if \(generation === loadGeneration\.current\) setMessage\(String\(error\)\);\s*\}\s*finally \{\s*if \(generation === loadGeneration\.current\) setBusy\(false\);\s*\}/,
  "Success must be inside the successful try after both catalog updates; catch must retain the refresh error");
assert.doesNotMatch(load, /Array\.isArray\([sc]\)\s*\?\s*[sc]\s*:\s*\[\]/,
  "Malformed catalog responses must not become empty lists");
for (const validation of ['parseMasterDataCatalogList<Specialty>(s, "specialties")', 'parseMasterDataCatalogList<ProviderCategory>(c, "provider-categories")']) {
  const validationIndex = load.indexOf(validation);
  assert.ok(validationIndex >= 0, "Both catalogs must be validated");
  for (const setter of ["setSpecialties(", "setCategories("]) {
    assert.ok(validationIndex < load.indexOf(setter), "Both validations must precede either state setter");
  }
}
assert.equal((load.match(/setMessage\(successMessage\)/g) ?? []).length, 1,
  "Only the successful refresh branch may publish success");
assert.match(source, /useEffect\(\(\) => \{\s*void load\(\);\s*return \(\) => \{ loadGeneration\.current \+= 1; \};\s*\}, \[\]\);/,
  "Initial load must retain default feedback clearing");
const toggle = section("  async function toggleActive(", "  const card =");
assert.match(toggle, /await load\(\);/,
  "Activation refresh must retain default feedback clearing");
assert.doesNotMatch(toggle, /load\(t\.saved\)/);
console.log("PASS: master-data save feedback source-only contract (not DOM/API UAT)");
