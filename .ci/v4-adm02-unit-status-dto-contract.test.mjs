import test from "node:test";
import assert from "node:assert/strict";
import { readUnitSources, validateUnitStatusContract } from "./v4-adm02-unit-status-contract.mjs";

const sources = readUnitSources();

test("unchanged metadata-only DTO satisfies actual source validator", () => {
  assert.deepEqual(validateUnitStatusContract(sources), {
    sourceOnly: true,
    nestRuntimeExecuted: false,
  });
});

// Mutate the real DTO, not a separate hand-written validator or source grep.
// Required and readonly declarations must be denied just like optional active.
for (const declaration of ["active?: boolean;", "active: boolean;", "readonly active: boolean;"]) {
  test("actual source validator rejects DTO declaration: " + declaration, () => {
    validateUnitStatusContract(sources);
    const marker = "export interface UpdateUnitInput {";
    assert.ok(sources.service.includes(marker), "real DTO fixture boundary missing");
    const service = sources.service.replace(marker, marker + "\n  " + declaration);
    assert.notEqual(service, sources.service, "mutation must change source");
    assert.throws(() => validateUnitStatusContract({ ...sources, service }),
      { message: "generic DTO must not accept active" });
  });
}
