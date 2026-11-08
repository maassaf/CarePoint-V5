// Source-only contract guard; does not execute React, fetch, or DOM behavior.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/master-data/page.tsx", import.meta.url), "utf8");
const start = source.indexOf("  async function load(");
const end = source.indexOf("  const specialtyParents", start);
assert.ok(start >= 0 && end > start, "Refresh source boundaries must exist");
const refresh = source.slice(start, end);
assert.match(source, /import \{[^}]*\buseRef\b[^}]*\} from "react";/, "React must provide persistent generation ownership");
assert.match(source, /export default function MasterDataPage\(\) \{[\s\S]*?const loadGeneration = useRef\(0\);/, "Generation must persist across component renders");
assert.equal((source.match(/loadGeneration\.current\s*=/g) ?? []).length, 0, "Never reset generation, including effect replay");
assert.match(refresh, /async function load\(successMessage = ""\) \{\s*const generation = \+\+loadGeneration\.current;\s*setBusy\(true\);\s*setMessage\(""\);/, "Newest started refresh owns busy and feedback");
assert.match(refresh, /const \[s, c\] = await Promise\.all\(\[\s*request\("\/api\/admin\/master-data\/specialties"\),\s*request\("\/api\/admin\/master-data\/provider-categories"\),\s*\]\);\s*if \(generation !== loadGeneration\.current\) return;\s*const validatedSpecialties = parseMasterDataCatalogList<Specialty>\(s, "specialties"\);\s*const validatedCategories = parseMasterDataCatalogList<ProviderCategory>\(c, "provider-categories"\);\s*setSpecialties\(validatedSpecialties\);\s*setCategories\(validatedCategories\);\s*if \(successMessage\) setMessage\(successMessage\);/, "Only current success may validate both original catalogs atomically and publish Saved, with no intervening await");
assert.match(refresh, /catch \(error\) \{\s*if \(generation === loadGeneration\.current\) setMessage\(String\(error\)\);\s*\}/, "Stale failure cannot overwrite newer feedback");
assert.match(refresh, /finally \{\s*if \(generation === loadGeneration\.current\) setBusy\(false\);\s*\}/, "Stale finally cannot release a newer refresh busy state");
assert.match(refresh, /useEffect\(\(\) => \{\s*void load\(\);\s*return \(\) => \{ loadGeneration\.current \+= 1; \};\s*\}, \[\]\);/, "Cleanup invalidates pending loads; Strict Mode replay starts a fresh generation");
assert.equal((refresh.match(/setMessage\(String\(error\)\)/g) ?? []).length, 1, "No extra unguarded refresh error publisher");
assert.equal((refresh.match(/setBusy\(false\)/g) ?? []).length, 1, "No extra unguarded refresh busy release");
console.log("PASS: master-data latest refresh source-only contract (not React DOM/API UAT)");
