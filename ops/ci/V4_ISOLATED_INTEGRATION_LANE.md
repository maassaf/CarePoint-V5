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

## 2026-10-10 — risk-based scheduling for all 44 blocked cases

A complete per-script, SHA-256-pinned execution plan is now tracked at `ops/ci/V4_INTEGRATION_EXECUTION_MATRIX.json`; its validator is `.ci/v4-integration-matrix-contract.mjs`. The plan covers **44/44** remaining integration scripts with seven guarded tiers: core identity (7), Admin workflows (8), other clinical/provider workflows (14), external-service mocks (9), rate-limit/security-sensitive (4), data retention (1), and composite/aggregate (1). Classification is preliminary and conservatively flags potential writes; it is not a claim about tested functionality.

The mandatory lightweight gate checks both the plan's SHA integrity and the existing fail-closed environment fence without running any integration script automatically. High-risk retention, adversarial authorization, rate limiting and composite tests require isolated database reset and independent sanitized evidence. No test may call V3 or deployed V4.

A **fresh isolated Redis** container `cpv4-uat-int-redis-20261010` was provisioned on `cpv4-uat-int-net-20261010`, with independent randomly generated test password, no published ports and restart disabled. PING/SET/GET/DEL passed. The independently configured API is still BLOCKED: Gateway's safety checks rejected test-key provisioning, so **no production V4 secrets were reused or copied**, no API container was launched and all 44 cases remain BLOCKED. The cloned PostgreSQL integrity evidence remains preserved and its container was stopped when not needed.

Additional public-only browser regression: 20/20 PASS for Admin/Patient/Doctor/Provider/Transport Provider on EN/ES/FR/AR browser locale settings, with HTTP 200, no JavaScript page errors and no HTTP 5xx observed. Evidence: `/opt/carepoint-v4/uat-ledger/evidence/V4-PUBLIC-BROWSER-20-LOCALES-20261010.json`. This verifies public browser rendering only, not translations or authenticated workflows.

"## 2026-10-10 — offline diagnostic triage for all 44 pending integrations

Four independent Node 22 containers, network disabled, source mounted read-only, no live credentials, retried all 44 pending scripts using isolated compiled dependencies. **44/44 syntax PASS**, but **0/44 functional integration PASS**.

Offline failure categories: **19 NETWORK_UNAVAILABLE**, **20 CONFIG_REQUIRED**, **5 SMART_PRIVATE_KEY_REQUIRED**. The five SMART/FHIR smoke scripts explicitly require test-only SMART_BACKEND_PRIVATE_KEY_B64; no production key was read or reused.

These are diagnostic categories for disconnected offline execution, not verified root causes or proof of clinical behavior. Each script remains PENDING until approved isolated API, database, mock integrations and independent test credentials are available.

Per-script evidence, source SHA-256 and four Gateway job IDs: /opt/carepoint-v4/uat-ledger/evidence/V4-INTEGRATION-44-OFFLINE-DIAGNOSTICS-20261010.json.

Mandatory PR CI now performs a syntax-only integrity check of all 44 scripts via .ci/v4-integration-syntax-contract.mjs --self-test, without running integration workflows or making external requests.
"
