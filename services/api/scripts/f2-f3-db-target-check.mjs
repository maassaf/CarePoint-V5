import assert from "node:assert/strict";

/**
 * Fail-closed guard for destructive-capable synthetic acceptance fixtures.
 *
 * The Docker Compose service alias "postgres" is permitted only inside an
 * explicitly confirmed isolated CI job. Arbitrary network hosts, databases
 * and production credentials are never permitted.
 */
export function assertF3SyntheticDatabaseTarget(env = process.env) {
  const url = new URL(env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  assert.equal(env.NODE_ENV, "test", "F3 acceptance requires test mode");
  assert.equal(env.CAREPOINT_JOURNEYS_DB_ACCEPTANCE, "true",
    "F3 acceptance requires an explicit fixture opt-in");
  assert.ok(["postgresql:", "postgres:"].includes(url.protocol),
    "F3 acceptance requires PostgreSQL");
  assert.equal(url.pathname, "/carepoint_f3_test",
    "F3 acceptance requires a dedicated synthetic test database");

  const isLoopback = ["127.0.0.1", "localhost"].includes(url.hostname);
  const isControlledCiService =
    env.CI === "true" &&
    env.CAREPOINT_JOURNEYS_DISPOSABLE_DB_CONFIRM === "ISOLATED_F3_SYNTHETIC_ONLY" &&
    url.hostname === "postgres" &&
    url.port === "5432" &&
    url.username === "carepoint";

  assert.ok(isLoopback || isControlledCiService,
    "F3 acceptance requires loopback or a confirmed isolated CI PostgreSQL service");
  return { hostType: isLoopback ? "loopback" : "isolated_ci_service" };
}
