import assert from "node:assert/strict";
import test from "node:test";
import { parseMasterDataCatalogList } from "../lib/master-data-catalog-validation.mjs";

for (const [kind, field] of [["specialties", "code"], ["provider-categories", "slug"]]) {
  test(kind + ": accepts empty arrays unchanged", () => {
    const rows = [];
    assert.strictEqual(parseMasterDataCatalogList(rows, kind), rows);
  });
  test(kind + ": preserves originals, extra fields and partial translations without mutation", () => {
    const rows = Object.freeze([
      Object.freeze({ id: " one ", [field]: " code ", labels: Object.freeze({ en: "Example" }), extra: 42 }),
      Object.freeze({ id: "two", [field]: "other", labels: Object.freeze({ ar: "مثال", fr: "" }) }),
      Object.freeze({ id: "three", [field]: "legacy" }),
    ]);
    const before = JSON.stringify(rows);
    const result = parseMasterDataCatalogList(rows, kind);
    assert.strictEqual(result, rows);
    rows.forEach((row, index) => assert.strictEqual(result[index], row));
    assert.equal(JSON.stringify(rows), before);
  });
  test(kind + ": rejects non-array responses", () => {
    for (const value of [null, undefined, {}, { data: [] }, "", "[]", 0, true]) {
      assert.throws(() => parseMasterDataCatalogList(value, kind), new RegExp(kind + ".*array", "i"));
    }
  });
  test(kind + ": rejects null, primitive and array rows", () => {
    for (const row of [null, undefined, [], "row", 1, false]) {
      assert.throws(() => parseMasterDataCatalogList([{ id: "valid", [field]: "valid" }, row], kind),
        new RegExp(kind + ".*1.*object", "i"));
    }
  });
  for (const required of ["id", field]) {
    test(kind + ": rejects missing, blank and non-string " + required, () => {
      for (const value of [undefined, null, "", " \t\n", 0, false, {}, []]) {
        const row = { id: "id", [field]: "key", [required]: value };
        assert.throws(() => parseMasterDataCatalogList([row], kind),
          new RegExp(kind + ".*0.*" + required, "i"));
      }
    });
  }
}
