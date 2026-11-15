import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const fixture = () => ({
  rootPackage: JSON.parse(read("package.json")),
  apiPackage: JSON.parse(read("services/api/package.json")),
  adminPackage: JSON.parse(read("apps/admin/package.json")),
  lock: JSON.parse(read("package-lock.json")),
  expectedDigest: read(".ci/npm-package-lock.canonical.sha256").trim().split(/\s+/)[0],
});

function canonicalize(input) {
  if (Array.isArray(input)) return input.map(canonicalize);
  if (!input || typeof input !== "object") return input;
  return Object.fromEntries(
    Object.keys(input).sort().map((key) => [key, canonicalize(input[key])]),
  );
}
function findVersions(lock, name) {
  return Object.entries(lock.packages ?? {})
    .filter(([location]) => location === `node_modules/${name}` ||
      location.endsWith(`/node_modules/${name}`))
    .map(([, pkg]) => pkg.version);
}
export function checkSecurityPatch({ rootPackage, apiPackage, adminPackage, lock, expectedDigest }) {
  assert.equal(rootPackage.engines.node, ">=22.11.0 <25");
  assert.equal(rootPackage.engines.npm, ">=10");
  assert.equal(adminPackage.dependencies.next, "16.4.6");
  assert.equal(lock.packages["apps/admin"].dependencies.next, "16.4.6");
  const patches = {
    multer: "2.5.0",
    "body-parser": "2.4.0",
    "fast-uri": "3.1.9",
    qs: "6.17.1",
  };
  for (const [name, version] of Object.entries(patches)) {
    assert.equal(rootPackage.overrides[name], version,
      `critical/high security resolution cannot drift for ${name}`);
    const found = findVersions(lock, name);
    assert.ok(found.length > 0, `${name} must exist in the installed graph`);
    assert.ok(found.every((v) => v === version),
      `${name} must not resolve to any vulnerable old version`);
  }
  assert.deepEqual(findVersions(lock, "next"), ["16.4.6"]);
  assert.equal(rootPackage.overrides["deepmerge-ts"], "^8.0.1");
  const approvedCli = apiPackage.devDependencies?.["@nestjs/cli"];
  const expectedCli = approvedCli === "12.0.13" ? "12.0.13" :
    approvedCli === ">=11 <12" ? "11.0.24" : null;
  assert.ok(expectedCli, "Nest CLI must be one explicitly reviewed exact toolchain");
  assert.deepEqual(findVersions(lock, "@nestjs/cli"), [expectedCli],
    "Nest CLI installed graph must match its reviewed manifest");
  if (expectedCli === "12.0.13") {
    assert.equal(lock.packages["node_modules/typescript"]?.version, "5.9.3");
    assert.equal(lock.packages["node_modules/@nestjs/cli/node_modules/typescript"]?.version, "6.0.3");
  }
  const calculatedDigest = createHash("sha256")
    .update(JSON.stringify(canonicalize(lock))).digest("hex");
  assert.match(expectedDigest, /^[a-f0-9]{64}$/);
  assert.equal(calculatedDigest, expectedDigest);
  return Object.freeze({
    status: "NPM_SECURITY_PATCH_GRAPH_CONTRACT_PASS_SOURCE_ONLY",
    resolvedPackages: Object.keys(lock.packages).length,
    criticalHighFixedDependencyFamilies: 5,
    remainingDevelopmentToolAdvisoriesNotProvenFixed: expectedCli === "11.0.24",
    liveProductionTestsExecuted: false,
  });
}
test("exact security patch versions and canonical lockfile digest", () => {
  const result = checkSecurityPatch(fixture());
  assert.equal(result.criticalHighFixedDependencyFamilies, 5);
  assert.equal(result.resolvedPackages,
    result.remainingDevelopmentToolAdvisoriesNotProvenFixed ? 492 : 381);
  assert.equal(result.liveProductionTestsExecuted, false);
});

for (const [name, mutate] of [
  ["Next direct downgrade", (d) => { d.adminPackage.dependencies.next = "16.3.8"; }],
  ["Next workspace lock drift", (d) => { d.lock.packages["apps/admin"].dependencies.next = "16.3.8"; }],
  ["Next installed graph downgrade", (d) => { d.lock.packages["node_modules/next"].version = "16.3.8"; }],
  ["Multer override removal", (d) => { delete d.rootPackage.overrides.multer; }],
  ["Multer installed downgrade", (d) => { d.lock.packages["node_modules/multer"].version = "2.4.0"; }],
  ["Body-parser override rollback", (d) => { d.rootPackage.overrides["body-parser"] = "2.3.0"; }],
  ["Fast-uri installed downgrade", (d) => { d.lock.packages["node_modules/fast-uri"].version = "3.1.8"; }],
  ["QS override rollback", (d) => { d.rootPackage.overrides.qs = "6.16.0"; }],
  ["silently breaking Nest toolchain", (d) => { d.lock.packages["node_modules/@nestjs/cli"].version = "13.0.0"; }],
  ["unreviewed Nest CLI manifest range", (d) => { d.apiPackage.devDependencies["@nestjs/cli"] = "^12.0.0"; }],
  ["canonical lockfile tampering", (d) => { d.expectedDigest = "0".repeat(64); }],
  ["wrong Node baseline", (d) => { d.rootPackage.engines.node = ">=18"; }],
]) {
  test("reject " + name, () => {
    const data = fixture();
    mutate(data);
    assert.throws(() => checkSecurityPatch(data));
  });
}
