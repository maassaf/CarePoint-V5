import assert from "node:assert/strict";
import test from "node:test";
import { missingMasterDataLabelLocales } from "../lib/master-data-label-validation.mjs";

test("all empty translations are missing in EN/AR/FR/ES order", () => {
  assert.deepEqual(missingMasterDataLabelLocales({ es: "", fr: "", ar: "", en: "" }), ["en", "ar", "fr", "es"]);
});

for (const [locale, labels] of [
  ["en", { en: "", ar: "طب", fr: "Médecine", es: "Medicina" }],
  ["ar", { en: "Medicine", ar: "", fr: "Médecine", es: "Medicina" }],
  ["fr", { en: "Medicine", ar: "طب", fr: "", es: "Medicina" }],
  ["es", { en: "Medicine", ar: "طب", fr: "Médecine", es: "" }],
]) {
  test(`a single missing ${locale.toUpperCase()} translation is rejected`, () => {
    assert.deepEqual(missingMasterDataLabelLocales(labels), [locale]);
  });
}

for (const [name, labels, expected] of [
  ["zero EN", { en: 0, ar: "طب", fr: "Médecine", es: "Medicina" }, ["en"]],
  ["zero AR", { en: "Medicine", ar: 0, fr: "Médecine", es: "Medicina" }, ["ar"]],
  ["zero FR", { en: "Medicine", ar: "طب", fr: 0, es: "Medicina" }, ["fr"]],
  ["zero ES", { en: "Medicine", ar: "طب", fr: "Médecine", es: 0 }, ["es"]],
  ["false EN", { en: false, ar: "طب", fr: "Médecine", es: "Medicina" }, ["en"]],
  ["false AR", { en: "Medicine", ar: false, fr: "Médecine", es: "Medicina" }, ["ar"]],
  ["false FR", { en: "Medicine", ar: "طب", fr: false, es: "Medicina" }, ["fr"]],
  ["false ES", { en: "Medicine", ar: "طب", fr: "Médecine", es: false }, ["es"]],
  ["object EN", { en: {}, ar: "طب", fr: "Médecine", es: "Medicina" }, ["en"]],
  ["object AR", { en: "Medicine", ar: {}, fr: "Médecine", es: "Medicina" }, ["ar"]],
  ["object FR", { en: "Medicine", ar: "طب", fr: {}, es: "Medicina" }, ["fr"]],
  ["object ES", { en: "Medicine", ar: "طب", fr: "Médecine", es: {} }, ["es"]],
]) {
  test(`non-string ${name} translation is rejected without throwing`, () => {
    assert.deepEqual(missingMasterDataLabelLocales(labels), expected);
  });
}

test("whitespace-only translations use the API trim boundary", () => {
  assert.deepEqual(missingMasterDataLabelLocales({ en: " \t\n", ar: "\u00a0", fr: "\u2003", es: "\r " }), ["en", "ar", "fr", "es"]);
});

test("nonempty Arabic and Unicode translations are accepted without mutating input", () => {
  const labels = Object.freeze({ en: " Medicine ", ar: " طب ", fr: " Médecine ", es: " Medicina " });
  assert.deepEqual(missingMasterDataLabelLocales(labels), []);
  assert.equal(labels.en, " Medicine ");
  assert.equal(labels.ar, " طب ");
});

test("missing keys and nullish translations are missing in stable locale order", () => {
  assert.deepEqual(missingMasterDataLabelLocales({ es: undefined, ar: "طب", fr: null }), ["en", "fr", "es"]);
  assert.deepEqual(missingMasterDataLabelLocales({}), ["en", "ar", "fr", "es"]);
});

test("nullish label maps have all four missing translations", () => {
  assert.deepEqual(missingMasterDataLabelLocales(null), ["en", "ar", "fr", "es"]);
  assert.deepEqual(missingMasterDataLabelLocales(undefined), ["en", "ar", "fr", "es"]);
});

test("correcting one translation clears only that missing locale", () => {
  const labels = { en: "Medicine", ar: " ", fr: "", es: "Medicina" };
  assert.deepEqual(missingMasterDataLabelLocales(labels), ["ar", "fr"]);
  labels.ar = "طب";
  assert.deepEqual(missingMasterDataLabelLocales(labels), ["fr"]);
  labels.fr = "Médecine";
  assert.deepEqual(missingMasterDataLabelLocales(labels), []);
});
