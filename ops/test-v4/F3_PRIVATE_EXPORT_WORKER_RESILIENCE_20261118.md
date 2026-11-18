# CarePoint-V4 F3 — Isolated Clinical Export Worker Resilience Fix

Observed: 2026-11-18 UTC
Status: PATCH_STAGED_NOT_DEPLOYED

## Incident and runtime scope

The **selected private F3 API** container (cpv4uatf3private20261117-api-1)
stopped with exit code 1 on 2026-11-18 at 02:50:13 UTC. Logs identified
Prisma P1001 ("Can't reach database server at postgres:5432") from the
PatientClinicalExportService cleanup worker. The container was not OOM-killed;
the private PostgreSQL container later reported healthy.

The source issue: onModuleInit, the recurring 2-second poll timer, and create()
used fire-and-forget async runOnce() calls with no rejection handler. When
cleanupExpired() rejected with a temporary database connection failure, the
rejected Promise escaped and Node.js 22 terminated the API process.

The private F3 API was started again using a targeted start operation,
without recreation, migration, image rebuild, or changes to V3/public V4.
Its /api/v1/health and /api/v1/health/ready endpoints returned 200 and the
selected runtime SHA:
f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e.

## Proposed minimal source change

Change only services/api/src/modules/patient-clinical-export/patient-clinical-export.service.ts:

- Add a guarded triggerWorker() wrapper around runOnce(), and call that wrapper
  from the three existing fire-and-forget entry points.
- Catch rejected polling jobs rather than allowing unhandled rejections to
  terminate the whole process. The existing runOnce() finally block continues
  resetting the running flag so the next poll may retry.
- Report only a short, validated error identifier (e.g. Prisma P1001), never
  raw connection strings or arbitrary error messages.
- Rate limit worker-failure logs to once per minute to avoid log flooding
  during a sustained database interruption.
- Keep existing job-state transitions, expiration behavior, idempotency,
  permissions, clinical audit fields and storage semantics unchanged.

This is a **candidate patch**, not a deployed production or private F3 runtime
fix, and no clinical UAT PASS is claimed.

## Verification

The included v4-clinical-export-worker-resilience.test.mjs parses the actual
TypeScript source with TypeScript 5.9.3, extracts the guarded method and
executes its emitted JavaScript in a synthetic isolated VM.

Tests cover source validity; all three lifecycle calls; catching P1001 without
leaking error text; throttling repeated failures; recovery after a successful
retry; malicious error code sanitization; unusual rejected values; and
preservation of the running/finally guard.

To run with the project's normally installed TypeScript dependency:

    node --test services/api/scripts/v4-clinical-export-worker-resilience.test.mjs

The working VPS image used a temporary read-only copy of TypeScript 5.9.3
for the test runner and removed it immediately afterward. No .env or secrets
were read or copied.

## Independent acceptance gates

- Complete TypeScript project typecheck and API build in an isolated workspace.
- Execute full affected service tests, including a synthetic PostgreSQL
  disconnect and reconnect exercise with bounded workers.
- Independently verify retry timing, worker concurrency and clinical audit
  invariants. Existing similar worker entry points in other services require
  separate audit rather than assuming this patch protects them.
- Pass the unrelated critical Next.js Admin security gate. The selected F3
  Admin still uses vulnerable Next.js 16.3.8.
- Obtain separate authorization for any clinical/private-candidate deployment
  and retain rollback and exact served SHA checks. Do not touch public V4/V3.

Runtime recovery itself was verified, but a prolonged stability soak and
independent clinical UAT acceptance are not yet complete.
