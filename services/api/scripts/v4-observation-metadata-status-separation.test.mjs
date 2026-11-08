import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const source = read("../src/modules/observation/observation.service.ts");
const engine = read("../src/modules/observation/observation.engine.ts");
const routes = read("../src/modules/observation/observation.module.ts");
class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}

// Execute bounded production bodies, not a reimplementation. Fail closed on
// boundary/signature changes; strip only the TypeScript constructs present here.
function bounded(text, start, end) {
  assert.equal(text.split(start).length, 2, "unique start boundary");
  const body = text.split(start)[1].split(end);
  assert.equal(body.length, 2, "unique end boundary");
  return body[0].replace(/\n  }\s*$/, "");
}
function method(name, next, signature) {
  return bounded(source, signature, "\n  " + next)
    .replaceAll(" as unknown as Prisma.InputJsonValue", "");
}
const updateBody = method("updateMetric", "async setMetricActive(",
  "  async updateMetric(_principal: AuthPrincipal, metricId: string, input: UpdateMetricInput) {");
const statusBody = method("setMetricActive", "async createMetricVersion(",
  "  async setMetricActive(_principal: AuthPrincipal, metricId: string, active: boolean) {");
const labelsBody = bounded(source,
  "  private labels(input: unknown, field: string): Labels {", "\n  private dimension(")
  .replace(" as Record<string, unknown>", "")
  .replace(": Record<string, string>", "")
  .replace('["en", "ar", "fr", "es"] as const', '["en", "ar", "fr", "es"]')
  .replace(" as unknown as Labels", "");
const dimensionBody = bounded(source,
  "  private dimension(input: unknown): string {", "\n  private sourceType(");
const normalizeBody = bounded(engine,
  "export function normalizeMetricCode(value: unknown): string {", "\nexport function isGlucoseMetricCode(")
  // Engine functions close without class indentation.
  .replace(/\n}\s*$/, "");
const runtime = vm.runInNewContext(
  "(function(){ function normalizeMetricCode(value) {" + normalizeBody + "\n}" +
  "return { async updateMetric(_principal, metricId, input) {" + updateBody +
  "\n}, async setMetricActive(_principal, metricId, active) {" + statusBody +
  "\n}, labels(input, field) {" + labelsBody +
  "\n}, dimension(input) {" + dimensionBody + "\n} }; })()",
  { BadRequestException, ConflictException, NotFoundException },
  { timeout: 1000 },
);
const plain = (value) => JSON.parse(JSON.stringify(value));
function fixture({ missing = false, versions = 0, observations = 0, active = false } = {}) {
  const row = { id: "metric-1", code: "WEIGHT", category: "MASS",
    labels: { en: "Weight" }, active, _count: { versions, observations } };
  const calls = [];
  const context = { ...runtime, prisma: { observationType: {
    async findUnique(query) { calls.push(["findUnique", plain(query)]); return missing ? null : row; },
    async update(query) {
      calls.push(["update", plain(query)]);
      return { ...row, ...query.data, versions: [] };
    },
  } } };
  return { calls, edit: (input) => context.updateMetric({}, row.id, input),
    status: (value) => context.setMetricActive({}, row.id, value) };
}

// Removing the pre-DB own-property guard must fail these behavioral checks,
// including active:undefined (which a value-only check would accidentally allow).
for (const active of [true, false, "false", null, undefined, 0, {}, []]) {
  const f = fixture();
  await assert.rejects(f.edit({ active }), BadRequestException,
    "metadata must reject own active=" + String(active));
  assert.deepEqual(f.calls, [], "invalid status payload must not reach DB");
}
for (const input of [[], [1], "", "text", 0, 1, false, true, () => {}]) {
  const f = fixture();
  await assert.rejects(f.edit(input), BadRequestException, "non-object metadata");
  assert.deepEqual(f.calls, [], "malformed payload must not reach DB");
}
const hidden = Object.create(null);
Object.defineProperty(hidden, "active", { value: undefined });
const hiddenFixture = fixture();
await assert.rejects(hiddenFixture.edit(hidden), BadRequestException);
assert.deepEqual(hiddenFixture.calls, []);

for (const input of [undefined, null, {}, Object.create({ active: true })]) {
  const f = fixture();
  const result = await f.edit(input);
  assert.equal(result.active, false);
  assert.deepEqual(f.calls[1][1].data, {});
}
for (const active of [false, true]) {
  const f = fixture({ active });
  const result = await f.edit({
    code: " height ", category: " length ", labels: { en: " Height ", fr: " Taille " },
  });
  assert.equal(result.active, active, "metadata preserves activation");
  assert.deepEqual(f.calls, [
    ["findUnique", { where: { id: "metric-1" },
      include: { _count: { select: { versions: true, observations: true } } } }],
    ["update", { where: { id: "metric-1" },
      data: { code: "HEIGHT", category: "LENGTH", labels: { en: "Height", fr: "Taille" } },
      include: { versions: { orderBy: { version: "desc" } } } }],
  ]);
}
for (const refs of [{ versions: 1 }, { observations: 1 }]) {
  const f = fixture(refs);
  await assert.rejects(f.edit({ code: "HEIGHT" }), ConflictException);
  assert.equal(f.calls.length, 1, "referenced code must not be written");
  const unchanged = fixture(refs);
  await unchanged.edit({ code: " weight " });
  assert.deepEqual(unchanged.calls[1][1].data, { code: "WEIGHT" });
}
const missing = fixture({ missing: true });
await assert.rejects(missing.edit({}), NotFoundException);
assert.equal(missing.calls.length, 1);
for (const input of [{ code: "!" }, { category: 0 }, { labels: {} }, { labels: [] }]) {
  const f = fixture();
  await assert.rejects(f.edit(input), BadRequestException);
  assert.equal(f.calls.length, 1, "invalid metadata fields must never be written");
}
for (const active of [false, true]) {
  const f = fixture({ active: !active });
  assert.equal((await f.status(active)).active, active, "dedicated status still updates activation");
  assert.deepEqual(f.calls[1][1].data, { active });
}
const dto = source.match(/export interface UpdateMetricInput \{([\s\S]*?)\n}/);
assert.ok(dto, "metadata DTO exists");
assert.doesNotMatch(dto[1], /\bactive\s*\??\s*:/, "activation absent from metadata DTO");
assert.match(routes, /@Patch\(":metricId\/status"\)[\s\S]*?typeof body\?\.active !== "boolean"/,
  "status HTTP route retains strict boolean validation");
console.log("Observation metadata/status separation: real bounded-method regression passed (Node source/model; no Nest/Prisma integration).");
