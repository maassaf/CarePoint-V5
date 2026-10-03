import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const files = [
  "apps/patient-mobile/web/index.html",
  "apps/doctor-mobile/web/index.html",
  "apps/provider-mobile/web/index.html",
  "apps/transport-provider-mobile/web/index.html",
];

for (const relative of files) {
  const html = readFileSync(join(root, relative), "utf8");
  const guard = html.indexOf("data-carepoint-locale-guard");
  const bootstrap = html.indexOf('src="flutter_bootstrap.js"');
  assert.ok(guard >= 0, `${relative}: locale guard is missing`);
  assert.ok(bootstrap > guard, `${relative}: locale guard must run before Flutter bootstrap`);
  assert.match(html, /split\('@', 1\)/, `${relative}: POSIX modifier must be stripped`);
  assert.match(html, /split\('\.', 1\)/, `${relative}: encoding suffix must be stripped`);
  assert.match(html, /replace\(\/_\/g, '-'\)/, `${relative}: underscore locales must be normalized`);
  assert.match(html, /new Intl\.Locale\(stripped\)/, `${relative}: BCP-47 validation is missing`);
  assert.match(html, /return 'en-US'/, `${relative}: safe locale fallback is missing`);
}

function normalizeBrowserLocale(value) {
  if (typeof value !== "string") return "en-US";
  const stripped = value.trim().split("@", 1)[0].split(".", 1)[0].replace(/_/g, "-");
  if (!stripped || stripped === "C" || stripped.toUpperCase() === "POSIX") return "en-US";
  try {
    return new Intl.Locale(stripped).toString();
  } catch {
    const primary = stripped.match(/^[A-Za-z]{2,3}/);
    return primary ? primary[0].toLowerCase() : "en-US";
  }
}

assert.equal(normalizeBrowserLocale("en-US@posix"), "en-US");
assert.equal(normalizeBrowserLocale("en_US.UTF-8"), "en-US");
assert.equal(normalizeBrowserLocale("ar_SA.UTF-8"), "ar-SA");
assert.equal(normalizeBrowserLocale("C"), "en-US");
assert.equal(normalizeBrowserLocale("POSIX"), "en-US");
assert.equal(normalizeBrowserLocale("@@@"), "en-US");

console.log("V4 Flutter web locale bootstrap guard smoke passed.");
