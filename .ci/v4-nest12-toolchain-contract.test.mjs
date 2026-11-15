import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, source), "utf8");
const load = () => ({
  root: JSON.parse(read("package.json")),
  api: JSON.parse(read("services/api/package.json")),
  admin: JSON.parse(read("apps/admin/package.json")),
  lock: JSON.parse(read("package-lock.json")),
  canonicalDigest: read(".ci/npm-package-lock.canonical.sha256").trim(),
});

const versions = (lock, name) =>
  Object.entries(lock.packages ?? {})
    .filter(([key]) => key === "node_modules/" + name ||
      key.endsWith("/node_modules/" + name))
    .map(([path, item]) => ({ path, version: item.version }));

function canonicalize(x) {
  if (Array.isArray(x)) return x.map(canonicalize);
  if (x && typeof x === "object") {
    return Object.fromEntries(
      Object.keys(x).sort().map((key) => [key, canonicalize(x[key])]),
    );
  }
  return x;
}

export function validateNest12Toolchain(f) {
  assert.equal(f.api.devDependencies["@nestjs/cli"], "12.0.13");
  assert.equal(f.api.devDependencies.typescript, ">=5.8 <6");
  assert.equal(f.admin.devDependencies.typescript, ">=5.8 <6");
  assert.equal(f.root.engines.node, ">=22.11.0 <25");
  assert.equal(f.admin.dependencies.next, "16.4.6");
  assert.deepEqual(versions(f.lock, "@nestjs/cli"), [
    { path: "node_modules/@nestjs/cli", version: "12.0.13" },
  ]);
  assert.equal(f.lock.packages["node_modules/typescript"]?.version, "5.9.3");
  assert.equal(
    f.lock.packages["node_modules/@nestjs/cli/node_modules/typescript"]?.version,
    "6.0.3",
  );
  assert.equal(
    f.lock.packages["node_modules/@nestjs/cli/node_modules/@nestjs/schematics"]?.version,
    "12.0.13",
  );
  for (const name of ["deepmerge", "glob", "fork-ts-checker-webpack-plugin"]) {
    assert.deepEqual(versions(f.lock, name), [], name + " must not remain in toolchain graph");
  }
  for (const [name, expected] of Object.entries({
    next: "16.4.6", multer: "2.5.0",
    "body-parser": "2.4.0", "fast-uri": "3.1.9", qs: "6.17.1",
  })) {
    const found = versions(f.lock, name).map((item) => item.version);
    assert.ok(found.length > 0);
    assert.ok(found.every((v) => v === expected), name + " remediation must be preserved");
  }
  const digest = createHash("sha256")
    .update(JSON.stringify(canonicalize(f.lock))).digest("hex");
  assert.equal(digest, f.canonicalDigest);
  return {
    validation: "NEST12_EXPERIMENT_SOURCE_GRAPH_PASS",
    packages: Object.keys(f.lock.packages).length,
    clinicalUatExecuted: false,
    productionDeployAuthorized: false,
  };
}

test("NestJS CLI 12 remains isolated from project TypeScript 5 and retains security fixes", () => {
  const result = validateNest12Toolchain(load());
  assert.equal(result.packages, 381);
  assert.equal(result.clinicalUatExecuted, false);
  assert.equal(result.productionDeployAuthorized, false);
});
for (const [name, mutate] of [
  ["Nest CLI 11 rollback", (d) => { d.api.devDependencies["@nestjs/cli"] = ">=11 <12"; }],
  ["unreviewed Nest CLI version", (d) => { d.lock.packages["node_modules/@nestjs/cli"].version = "12.1.0"; }],
  ["project TypeScript 6", (d) => { d.lock.packages["node_modules/typescript"].version = "6.0.3"; }],
  ["project TypeScript range changed", (d) => { d.api.devDependencies.typescript = ">=6"; }],
  ["missing isolated TypeScript 6", (d) => { delete d.lock.packages["node_modules/@nestjs/cli/node_modules/typescript"]; }],
  ["outdated Nest schematics", (d) => { d.lock.packages["node_modules/@nestjs/cli/node_modules/@nestjs/schematics"].version = "11.1.0"; }],
  ["outdated Next.js", (d) => { d.admin.dependencies.next = "16.3.8"; }],
  ["outdated multer", (d) => { d.lock.packages["node_modules/multer"].version = "2.4.0"; }],
  ["reintroduced deepmerge", (d) => { d.lock.packages["node_modules/deepmerge"] = { version: "4.3.1" }; }],
  ["lock integrity drift", (d) => { d.canonicalDigest = "0".repeat(64); }],
]) {
  test("reject " + name, () => {
    const data = load();
    mutate(data);
    assert.throws(() => validateNest12Toolchain(data));
  });
}
