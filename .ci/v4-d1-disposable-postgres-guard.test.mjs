import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertDisposableProfessionalAcceptanceDatabase as ensurePrivateSyntheticDatabase } from
  "../services/api/test/professional-decision-disposable-db.guard.mjs";

const approved = Object.freeze({
  CI: "true",
  D1_POSTGRES_ISOLATED_ONLY: "true",
  PROFACC_SYNTHETIC_DB_DISPOSABLE: "profacc_synthetic",
  // No credentials in the test fixture. The isolated runner supplies its own
  // disposable connection only at execution time.
  DATABASE_URL: "postgresql://profacc@postgres:5432/profacc_synthetic?schema=public",
});

test("D1 permits only a specifically attested disposable CI PostgreSQL target", () => {
  assert.doesNotThrow(() => ensurePrivateSyntheticDatabase(approved));
});

for (const [name, overrides] of [
  ["missing CI authorization", { CI: undefined }],
  ["interactive manual run", { CI: "false" }],
  ["missing D1 isolation attestation", { D1_POSTGRES_ISOLATED_ONLY: undefined }],
  ["an unmarked database", { PROFACC_SYNTHETIC_DB_DISPOSABLE: undefined }],
  ["wrong DB name marker", { PROFACC_SYNTHETIC_DB_DISPOSABLE: "carepoint_v4_test" }],
  ["live V4 database", { DATABASE_URL: "postgresql://profacc@postgres:5432/carepoint_v4_test" }],
  ["remote IP address", { DATABASE_URL: "postgresql://profacc@167.86.92.207:5432/profacc_synthetic" }],
  ["loopback address", { DATABASE_URL: "postgresql://profacc@127.0.0.1:5432/profacc_synthetic" }],
  ["wrong port", { DATABASE_URL: "postgresql://profacc@postgres:5433/profacc_synthetic" }],
  ["wrong database role", { DATABASE_URL: "postgresql://root@postgres:5432/profacc_synthetic" }],
  ["wrong schema", { DATABASE_URL: "postgresql://profacc@postgres:5432/profacc_synthetic?schema=production" }],
  ["non-postgres connection", { DATABASE_URL: "https://profacc@postgres:5432/profacc_synthetic" }],
  ["malformed connection", { DATABASE_URL: "not-a-uri" }],
  ["missing connection", { DATABASE_URL: undefined }],
]) {
  test("D1 refuses " + name, () => {
    assert.throws(() => ensurePrivateSyntheticDatabase({ ...approved, ...overrides }), /D1_ISOLATION_DENIED/);
  });
}

test("real PostgreSQL integration imports the fail-closed guard before opening Prisma", () => {
  const source = readFileSync(new URL(
    "../services/api/test/refund-reservation.postgres.integration.mjs", import.meta.url,
  ), "utf8");
  const guard = source.indexOf("assertDisposableProfessionalAcceptanceDatabase(process.env)");
  const prisma = source.indexOf("const prisma = new PrismaClient()");
  assert.ok(guard > 0 && prisma > guard);
  assert.match(source, /D1 FAILED idempotency replay never restarts PSP/);
  assert.match(source, /createdOrReopened, false, 'never execute a second PSP call/);
  assert.match(source, /parallel operator and decline refunds cannot reserve/);
  assert.match(source, /successful and pending refunds share one capture-wide monetary ceiling/);
  assert.doesNotMatch(source, /DATABASE_URL\s*=/);
  assert.doesNotMatch(source, /localhost:5432|127\.0\.0\.1:5432/);
});
