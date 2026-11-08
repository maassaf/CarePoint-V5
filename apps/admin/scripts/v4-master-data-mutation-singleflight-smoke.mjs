// Source-only contract: does not execute React events, fetch, DOM, or backend UAT.
// Removing the shared pre-await lock, ownership guard, finally, or outer UI freeze must fail.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/master-data/page.tsx", import.meta.url), "utf8");
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing boundaries: ${start} / ${end}`);
  return source.slice(from, to);
}
assert.match(source, /const mutationLock = useRef\(false\);/, "Synchronous shared lock, not render-delayed state, rejects same-tick/double-click mutations");
assert.match(source, /const \[mutationPending, setMutationPending\] = useState\(false\);/);
assert.match(source, /const lifecycle = useRef\(0\);/);
assert.match(source, /const mounted = useRef\(false\);/);
assert.match(source, /useEffect\(\(\) => \{\s*mounted.current = true;\s*lifecycle.current \+= 1;\s*return \(\) => \{\s*mounted.current = false;\s*lifecycle.current \+= 1;\s*\};\s*\}, \[\]\);/, "StrictMode setup reactivates ownership; cleanup invalidates old continuations");
for (const [name, end] of [["saveSpecialty", "  async function saveCategory("], ["saveCategory", "  async function toggleActive("], ["toggleActive", "  const card ="]]) {
  const handler = section("  async function " + name + "(", end);
  assert.match(handler, /\{\s*if \(mutationLock.current \|\| !mounted.current\) return;/, name + ": queued overlap returns before validation/confirmation effects");
  const acquire = handler.indexOf("mutationLock.current = true;");
  const request = handler.indexOf("await request(");
  assert.ok(acquire >= 0 && acquire < request, name + ": acquire shared lock synchronously before API await");
  if (name !== "toggleActive") {
    assert.ok(handler.indexOf("if (missingLocales.length > 0)") < acquire);
    assert.match(handler, /if \(missingLocales.length > 0\) \{[\s\S]*?\.focus\(\);\s*return;\s*\}/, name + ": invalid draft returns without acquiring");
  } else {
    const confirmIndex = handler.indexOf("if (active && !window.confirm(t.confirmDeactivate)) return;");
    assert.ok(confirmIndex >= 0 && confirmIndex < acquire, "Cancelled deactivate leaves lock free");
  }
  assert.match(handler, /mutationLock.current = true;\s*setMutationPending\(true\);\s*const owner = lifecycle.current;/);
  assert.match(handler, /if \(!mounted.current \|\| owner !== lifecycle.current\) return;\s*(?:setSpecialtySaveAttempted\(false\);\s*setSpecialtyEdit\([^\n]+\);\s*|setCategorySaveAttempted\(false\);\s*setCategoryEdit\([^\n]+\);\s*)?await load\((?:t.saved)?\);/, name + ": obsolete success cannot reset editor or start refresh");
  assert.match(handler, /catch \(error\) \{\s*if \(mounted.current && owner === lifecycle.current\) setMessage\(String\(error\)\);\s*\} finally \{\s*mutationLock.current = false;\s*if \(mounted.current\) setMutationPending\(false\);\s*\}/, name + ": release after awaited refresh or failure, no stale error");
  assert.ok(handler.indexOf("await load(") < handler.indexOf("mutationLock.current = false;"), name + ": refresh remains inside single-flight");
}
assert.match(source, /\{mutationPending \? <p role="status">\{t.saving\}<\/p> : busy \? <p>\{t.loading\}<\/p> : tab === "specialties" \? <>[\s\S]*?<CatalogTable rows=\{specialties\}[\s\S]*?<CatalogTable rows=\{visibleCategories\}[\s\S]*?<\/>\}/, "Outer pending branch hides BOTH editors, Save/Cancel, and row Edit/Toggle controls");
assert.equal((source.match(/saving:"[^"]+"/g) ?? []).length, 4, "Saving feedback exists in all four locales");
for (const tab of ["specialties", "providers"]) {
  const button = source.split("\n").find(line => line.includes('onClick={()=>setTab("' + tab + '")}'));
  assert.ok(button, tab + ": tab button must exist");
  assert.ok(button.includes("disabled={mutationPending}"), tab + ": pending mutation prevents tab changes");
}
assert.match(source, /return \(\) => \{ loadGeneration.current \+= 1; \};/, "Existing GET cleanup invalidation retained");
console.log("PASS: master-data mutation single-flight source-only contract (not React events/DOM/API UAT)");
