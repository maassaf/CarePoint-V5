import test from "node:test";
import assert from "node:assert/strict";
import { readUnitSources, updateUnitSource, validateUnitStatusContract } from "./v4-adm02-unit-status-contract.mjs";

const sources = readUnitSources();
// Test the real checked-in source, never an invented compliant service fixture.
// Baseline RED is expected from active in the DTO/projection and absent guards.
test("real generic unit source closes active bypass and retains metadata/status contract", () => {
  assert.deepEqual(validateUnitStatusContract(sources), { sourceOnly: true, nestRuntimeExecuted: false });
});
test("real generic update has no active persistence bypass", () => {
  assert.doesNotMatch(updateUnitSource(sources.service), /active: Boolean\(input\.active\)/);
});

// This executes ONLY the unchanged JavaScript validation prefix extracted from
// the real TS method. No transpilation, Nest app, HTTP, database or service
// execution is claimed. The fake exception checks throw classification, not HTTP.
function prefix() {
  const body = updateUnitSource(sources.service);
  const end = body.indexOf("    const unitCode =");
  assert.ok(end > 0 && body.slice(0, end).includes("const details ="), "validation prefix missing before lookup (real baseline bypass)");
  class BadRequestException extends Error {}
  return { run: new Function("input", "BadRequestException", body.slice(0, end) + "\nreturn details;"), BadRequestException };
}
for (const [label, active] of [["undefined", undefined], ["false", false], ["true", true], ["null", null], ["string", "false"], ["zero", 0], ["object", {}]]) {
  test("source validation prefix rejects own active=" + label + " before metadata reaches lookup", () => {
    const { run, BadRequestException } = prefix();
    assert.throws(() => run({ active, dimension: "changed", labels: { en: "changed" }, hasOwnProperty: false }, BadRequestException),
      (error) => error instanceof BadRequestException && /\/status/.test(error.message));
  });
}
for (const [label, input] of [["array", []], ["string", "x"], ["number", 1], ["boolean", false], ["symbol", Symbol("x")], ["bigint", 1n]]) {
  test("source validation prefix rejects malformed " + label + " as BadRequestException", () => {
    const { run, BadRequestException } = prefix();
    assert.throws(() => run(input, BadRequestException), BadRequestException);
  });
}
test("source validation prefix normalizes nullish and accepts metadata without own active", () => {
  const { run, BadRequestException } = prefix();
  assert.deepEqual(run(null, BadRequestException), {});
  assert.deepEqual(run(undefined, BadRequestException), {});
  const metadata = { labels: { en: "Updated" }, dimension: "mass", hasOwnProperty: false };
  assert.equal(run(metadata, BadRequestException), metadata);
  const inherited = Object.create({ active: false });
  assert.equal(run(inherited, BadRequestException), inherited);
  const nullPrototype = Object.assign(Object.create(null), { active: undefined });
  assert.throws(() => run(nullPrototype, BadRequestException), BadRequestException);
});

const mutations = [
  ["removed own-key guard", 'Object.prototype.hasOwnProperty.call(details, "active")', "false"],
  ["truthy active guard", 'Object.prototype.hasOwnProperty.call(details, "active")', "details.active"],
  ["unsafe shadowable guard", 'Object.prototype.hasOwnProperty.call(details, "active")', 'details.hasOwnProperty("active")'],
  ["inherited-key guard", 'Object.prototype.hasOwnProperty.call(details, "active")', '"active" in details'],
  ["reintroduced active projection", "data: {\n              ...(details.dimension", "data: {\n              active: false,\n              ...(details.dimension"],
  ["missing array shape check", 'typeof details !== "object" || Array.isArray(details)', 'typeof details !== "object"'],
  ["missing primitive shape check", 'typeof details !== "object" || Array.isArray(details)', 'Array.isArray(details)'],
  ["lookup before rejection", "const details = input ?? {};", "await this.prisma.measurementUnit.findUnique({});\n    const details = input ?? {};"],
  ["write before rejection", "const details = input ?? {};", "await this.prisma.measurementUnit.update({});\n    const details = input ?? {};"],
  ["missing nullish normalization", "const details = input ?? {};", "const details = input;"],
  ["silent active discard", 'throw new BadRequestException("Use /status to change measurement unit activation.");', "delete details.active;"],
  ["metadata labels lost", "...(details.labels !== undefined", "...(false && details.labels !== undefined"],
  ["status allowed units guard removed", "version.allowedUnitCodes.includes(unitCode)", "false"],
  ["status canonical units guard removed", "version.canonicalUnitCode === unitCode", "false"],
  ["status ACTIVE filter weakened", 'where: { status: "ACTIVE" }', 'where: { status: "DRAFT" }'],
  ["status conflict removed", "if (inUse) throw new ConflictException", "if (false) throw new ConflictException"],
];
for (const [name, from, to] of mutations) {
  test("source contract detects mutation: " + name, () => {
    // Refuse missing/no-op fixtures; each mutation must be rejected independently.
    validateUnitStatusContract(sources);
    assert.ok(sources.service.includes(from), "mutation target missing: " + name);
    // Unit dimension checks also read version.canonicalUnitCode/allowedUnitCodes.
    // For dedicated status regressions mutate that method, never the earlier
    // metadata method; otherwise the fixture no longer exercises the guard.
    const statusBoundary = sources.service.indexOf("  async setUnitActive(");
    const statusEnd = sources.service.indexOf("  async createConversion(", statusBoundary);
    assert.ok(statusBoundary >= 0 && statusEnd > statusBoundary);
    const status = sources.service.slice(statusBoundary, statusEnd);
    const inStatus = name.startsWith("status ");
    if (inStatus) assert.ok(status.includes(from), "status-specific target missing: " + name);
    const service = inStatus
      ? sources.service.slice(0, statusBoundary) + status.replace(from, to) + sources.service.slice(statusEnd)
      : sources.service.replace(from, to);
    assert.notEqual(service, sources.service);
    assert.throws(() => validateUnitStatusContract({ ...sources, service }));
  });
}
for (const [name, from, to] of [
  ["status strict boolean removed", 'typeof body?.active !== "boolean"', "false"],
  ["CATALOG_MANAGE removed", '@RequirePermissions("CATALOG_MANAGE")', '@RequirePermissions("OTHER")'],
]) {
  test("source contract detects controller mutation: " + name, () => {
    validateUnitStatusContract(sources);
    const controller = sources.controller.replaceAll(from, to);
    assert.notEqual(controller, sources.controller);
    assert.throws(() => validateUnitStatusContract({ ...sources, controller }));
  });
}
