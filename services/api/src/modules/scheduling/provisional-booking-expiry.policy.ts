export interface ProvisionalExpiryConfiguration {
  enabled: boolean;
  ttlMinutes: number;
  pollMs: number;
  batchSize: number;
}

function boundedInteger(raw: string | undefined, name: string, min: number, max: number): number {
  if (!raw || !/^[0-9]+$/.test(raw)) throw new Error(`${name} must be explicitly configured as an integer.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} must be between ${min} and ${max}.`);
  return value;
}

export function provisionalExpiryConfiguration(env: NodeJS.ProcessEnv = process.env): ProvisionalExpiryConfiguration {
  const flag = env.PROVISIONAL_BOOKING_EXPIRY_ENABLED?.trim().toLowerCase();
  if (flag !== undefined && flag !== "true" && flag !== "false") throw new Error("PROVISIONAL_BOOKING_EXPIRY_ENABLED must be true or false.");
  if (flag !== "true") return { enabled: false, ttlMinutes: 15, pollMs: 60_000, batchSize: 25 };
  return {
    enabled: true,
    ttlMinutes: boundedInteger(env.PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES, "PROVISIONAL_BOOKING_EXPIRY_TTL_MINUTES", 10, 240),
    pollMs: boundedInteger(env.PROVISIONAL_BOOKING_EXPIRY_POLL_MS, "PROVISIONAL_BOOKING_EXPIRY_POLL_MS", 15_000, 3_600_000),
    batchSize: boundedInteger(env.PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE, "PROVISIONAL_BOOKING_EXPIRY_BATCH_SIZE", 1, 100),
  };
}
