/** Fail closed before a destructive, synthetic-only database integration run. */
export function assertDisposableProfessionalAcceptanceDatabase(env) {
  let destination;
  try {
    destination = new URL(env.DATABASE_URL ?? '');
  } catch {
    destination = undefined;
  }
  if (env.PROFACC_SYNTHETIC_DB_DISPOSABLE !== 'profacc_synthetic'
    || !['postgres:', 'postgresql:'].includes(destination?.protocol)
    || destination.pathname !== '/profacc_synthetic') {
    throw new Error('Refusing integration run: only an explicitly confirmed disposable /profacc_synthetic database is allowed.');
  }
}
