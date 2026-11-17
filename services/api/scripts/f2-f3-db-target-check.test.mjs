import assert from "node:assert/strict";
import test from "node:test";
import { assertF3SyntheticDatabaseTarget } from "./f2-f3-db-target-check.mjs";

const base = {
  NODE_ENV: "test",
  CAREPOINT_JOURNEYS_DB_ACCEPTANCE: "true",
  DATABASE_URL: "postgresql://carepoint:synthetic@127.0.0.1:5432/carepoint_f3_test?schema=public",
};
const ci = {
  ...base,
  CI: "true",
  CAREPOINT_JOURNEYS_DISPOSABLE_DB_CONFIRM: "ISOLATED_F3_SYNTHETIC_ONLY",
  DATABASE_URL: "postgresql://carepoint:synthetic@postgres:5432/carepoint_f3_test?schema=public",
};

test("synthetic localhost fixture remains supported", () => {
  assert.equal(assertF3SyntheticDatabaseTarget(base).hostType, "loopback");
  assert.equal(assertF3SyntheticDatabaseTarget({ ...base, DATABASE_URL: base.DATABASE_URL.replace("127.0.0.1", "localhost") }).hostType, "loopback");
});

test("Forgejo service DNS requires explicit isolated CI marker and identity", () => {
  assert.equal(assertF3SyntheticDatabaseTarget(ci).hostType, "isolated_ci_service");
});

for (const [name, input] of [
  ["missing CI", { ...ci, CI: undefined }],
  ["missing disposable confirmation", { ...ci, CAREPOINT_JOURNEYS_DISPOSABLE_DB_CONFIRM: undefined }],
  ["wrong CI confirmation", { ...ci, CAREPOINT_JOURNEYS_DISPOSABLE_DB_CONFIRM: "true" }],
  ["different service", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace("@postgres:", "@production-postgres:") }],
  ["wrong database", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace("/carepoint_f3_test", "/carepoint_v4") }],
  ["wrong PostgreSQL user", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace("://carepoint:", "://production:") }],
  ["wrong service port", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace(":5432", ":5433") }],
  ["wrong environment", { ...ci, NODE_ENV: "production" }],
  ["missing acceptance marker", { ...ci, CAREPOINT_JOURNEYS_DB_ACCEPTANCE: undefined }],
  ["non-PostgreSQL", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace("postgresql:", "https:") }],
  ["remote address with otherwise valid context", { ...ci, DATABASE_URL: ci.DATABASE_URL.replace("@postgres:", "@10.0.0.6:") }],
]) {
  test("reject " + name, () => {
    assert.throws(() => assertF3SyntheticDatabaseTarget(input));
  });
}
