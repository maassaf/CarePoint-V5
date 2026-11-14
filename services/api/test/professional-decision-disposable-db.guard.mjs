/**
 * Refuse all database integration work unless its target is explicitly marked
 * as a fresh, private, disposable, synthetic PostgreSQL service.
 *
 * Intentionally never accepts localhost, host IPs, VPS databases, or
 * connection strings from the active V3/V4 compose stacks.
 */
export function assertDisposableProfessionalAcceptanceDatabase(env) {
  let destination;
  try {
    destination = new URL(env.DATABASE_URL ?? "");
  } catch {
    destination = null;
  }

  const isolated =
    env.CI === "true" &&
    env.D1_POSTGRES_ISOLATED_ONLY === "true" &&
    env.PROFACC_SYNTHETIC_DB_DISPOSABLE === "profacc_synthetic" &&
    ["postgres:", "postgresql:"].includes(destination?.protocol) &&
    destination?.hostname === "postgres" &&
    destination.port === "5432" &&
    destination.username === "profacc" &&
    destination.pathname === "/profacc_synthetic" &&
    (!destination.searchParams.has("schema") ||
      destination.searchParams.get("schema") === "public");

  if (!isolated) {
    throw new Error(
      "D1_ISOLATION_DENIED: only CI=true with explicitly disposable, " +
      "private postgres:5432/profacc_synthetic may run these database tests.",
    );
  }
}
