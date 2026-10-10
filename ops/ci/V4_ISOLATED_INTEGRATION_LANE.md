# CarePoint-V4 — Isolated Integration Test Lane

Prepared 2026-10-10. The goal is to run **all 44 remaining API integration scripts**, without dropping tests, altering V3, or changing the deployed V4 services.

## Isolation already verified

- Isolated network `cpv4-uat-int-net-20261010` has Docker `Internal=true`.
- Standalone PostgreSQL container `cpv4-uat-int-postgres-20261010` has **no host-published ports**, restart disabled, memory limited, and private persistent volume `cpv4-uat-int-postgres-20261010`.
- Its database `carepoint_ua` was cloned using **read-only `pg_dump`** from the synthetic V4 test database. It is not mounted or network-attached to either V3 or live V4.
- All **12 selected core table counts match** the V4 source; checks for invalid indexes, unvalidated foreign keys, invalid appointment durations, patient/provider orphans, transport orphans, and overlapping active appointments returned **zero findings**.
- Machine-readable evidence: `/opt/carepoint-v4/uat-ledger/evidence/V4-ISOLATED-INTEGRATION-DB-AUDIT-20261010.json`.

## Fail-closed guard

Before running any integration scripts, execute `node .ci/v4-integration-isolation-fence.mjs --self-test` (offline validation), then `node .ci/v4-integration-isolation-fence.mjs --check` **inside the isolated test runner** with an independently authorized test-only environment.

The guard requires `CAREPOINT_V4_INTEGRATION_CONFIRM=isolated`, `NODE_ENV=test`, and the following **exact internal-only destinations**:

| Variable | Required destination |
| --- | --- |
| `CAREPOINT_API_URL` | `http://cpv4-uat-api:4200/api/v1` |
| `CAREPOINT_ADMIN_URL` | `http://cpv4-uat-admin:3200/` |
| `DATABASE_URL` | PostgreSQL host `cpv4-uat-db`, port `5432`, database `carepoint_ua` |
| `REDIS_URL` | Redis host `cpv4-uat-redis`, port `6379`, database `0` |

Payments, insurance, claims, notifications, telehealth, document scanning, and DICOMWeb providers must all be `mock`. Twilio, SMTP and SendGrid credentials must be absent. Neither host ports from V3 nor any live V4 database URL are allowed. The guard also checks that the 44 scripts still exist in the inventory.

## Remaining prerequisites — DO NOT RUN THE 44 YET

1. Start isolated Redis and independently configured API/Admin containers on the internal-only network, with **no host-published ports**, restart disabled and bounded resource limits.
2. Provision *new test-only* application encryption keys and test accounts through an approved secure channel. **Do not duplicate live V4 private credentials** into test containers. An attempt to reuse the active application's secret configuration was blocked by remote execution controls; it was not completed.
3. Verify the API image/source SHA, required migrations, synthetic bootstrap accounts, and all mock integrations against the cloned database; never run resets against V3 or active V4.
4. Execute the 44 scripts one at a time with resettable snapshots, independent logs and redacted evidence. Categorize `PASS`, `FAIL`, or `BLOCKED` per script and retain failing cases.
5. Tear down the test API/Redis promptly and stop the cloned PostgreSQL container after use; preserve the DB volume and evidence until controlled cleanup is approved.

**Current status:** database isolation and seven integrity checks PASS; isolated app/API configuration is **BLOCKED ON APPROVED TEST-ONLY SECRETS**; the **44 integration scripts are still PENDING**. No live clinical DB writes or V3/V4 deployment changes were performed. CI only invokes the safe `--self-test` guard, not the integration suite.
