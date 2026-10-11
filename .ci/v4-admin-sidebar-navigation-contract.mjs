import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const shell = readFileSync(new URL("../apps/admin/components/AppShell.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../apps/admin/app/sidebar-navigation.css", import.meta.url), "utf8");
const layout = readFileSync(new URL("../apps/admin/app/layout.tsx", import.meta.url), "utf8");
const groups = [...shell.matchAll(/key: "(people|care|business|governance|settings)",\s*heading:/g)].map((match) => match[1]);
assert.deepEqual(groups, ["people", "care", "business", "governance", "settings"]);

const items = [...shell.matchAll(/\{ id: "(\d{2})",\s*(?:labelKey: "[^"]+"|customLabel: [A-Za-z0-9]+),\s*href: "([^"]+)"(?:,\s*transportOnly: true)?\s*\}/g)]
  .map((match) => ({ id: match[1], href: match[2] }));
const expected = new Map([
  ["01", "/"], ["09", "/patients"], ["03", "/doctors"],
  ["02", "/providers"], ["27", "/transport-providers"],
  ["04", "/appointments"], ["06", "/telehealth"],
  ["18", "/patients/dependents"], ["20", "/patient-education"],
  ["24", "/devices"], ["05", "/finance"], ["07", "/analytics"],
  ["08", "/security"], ["11", "/privacy/exports"],
  ["12", "/governance"], ["16", "/clinical-access"],
  ["17", "/governance/expirations"], ["19", "/clinical-provenance"],
  ["26", "/master-data"], ["10", "/clinical-config/profile-schema"],
  ["13", "/clinical-config/observations"],
  ["14", "/clinical-config/alert-policies"],
  ["15", "/consent-policies"], ["21", "/medication-catalog"],
  ["22", "/questionnaires"], ["23", "/questionnaires/triggers"],
  ["25", "/integrations/devices"],
]);
assert.equal(items.length, 27, "Do not drop any existing navigation links");
assert.deepEqual(items, [...expected].map(([id, href]) => ({ id, href })));
assert.equal(new Set(items.map((item) => item.id)).size, items.length);
assert.equal(new Set(items.map((item) => item.href)).size, items.length);
assert.match(shell, /transportOnly:\s*true/);
assert.match(shell, /!item\.transportOnly \|\| transportModuleEnabled/);
assert.match(shell, /aria-current=\{active === item\.id \? "page" : undefined\}/);
assert.match(shell, /data-nav-group=\{group\.key\}/);
assert.match(shell, /<nav className="sidebar-nav"/);
assert.match(css, /\.sidebar-nav\s*\{[^}]*overflow-y:\s*auto/s);
assert.match(css, /\.sidebar-nav\s*\{[^}]*min-height:\s*0/s);
assert.match(css, /\.sidebar-nav\s*\{[^}]*flex:\s*1 1 auto/s);
assert.match(css, /@media\s*\(max-width:\s*780px\)\s*\{[\s\S]*\.sidebar \.sidebar-nav\s*\{[^}]*display:\s*flex/);
assert.match(css, /html\[dir="rtl"\] \.sidebar-nav/);
assert.match(layout, /import "\.\/sidebar-navigation\.css"/);
for (const loc of ["en", "es", "fr", "ar"]) {
  assert.match(shell, new RegExp("\\b" + loc + ": "));
}
console.log("V4_ADMIN_SIDEBAR_CONTRACT_PASS=27/27 routes; sections ordered; mobile, RTL, accessibility and scrolling validated statically");
