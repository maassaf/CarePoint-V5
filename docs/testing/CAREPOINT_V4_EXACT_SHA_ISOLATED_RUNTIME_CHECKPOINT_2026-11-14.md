# CarePoint-V4 exact-SHA isolated integration checkpoint — 2026-11-14

**Target source:** `36e92aff1e63195c8146eeabd7abab5c784ee774` (`feature/v4-uat-gate-combined-20261114`).

**Status:** SOURCE + SYNTHETIC POSTGRESQL INTEGRATION VERIFIED. AUTHENTICATED HTTP / VISUAL / 52-CASE UAT NOT VERIFIED. NOT PRIMARY_READY.

## Isolation and provenance

- A fresh source tree was exported with `git archive` from **exactly** the target commit under `/opt/carepoint-v4/validation/v4-runtime-lab-36e92aff-20261114/source`. No working-tree changes from the review documentation commits were mixed into source.
- Reused a **copied**, independently writable `node_modules` directory from the previous isolated lab only after checking the full project lockfile SHA-256 matched: `763a73cfcdad307fca00818e39d32bfc6229a8adf5186b14aa6b16cfa91379dd`.
- All Node compilation/test containers used a cached Node 22 image, an internal or disabled network, CPU/memory/PID/time limits, dropped capabilities and no Docker socket mount. Build writes occurred only within the dedicated copied source.
- A new internal Docker network `cpv4-uat52-36e92-net` and strictly named PostgreSQL 16 / Redis 7 disposable containers were created with no published host ports. Both PostgreSQL databases are synthetic, created only for this lab. Runtime-generated synthetic DB secrets remain outside Git in a restricted volatile directory; no production/staging secrets or existing service databases were read.
- Active V3/V4 stack, active test ports, production services, protected branches and earlier isolated labs were not modified.

## Evidence verified

| Requirement / check | Observed outcome | Evidence |
| --- | --- | --- |
| Exact-candidate contracts, identity and security | Source regression 478/478 PASS, separate identity 32/32 and PHI encryption 1/1 PASS | Earlier 2026-11-14 verification document and logs |
| Exact-candidate API build | Shared `contracts`, `identity`, `security` packages build; Prisma Client 6.19.3 generation; Nest API build PASS | `/opt/carepoint-v4/validation/v4-api-compile-36e92aff-20261114-r3.log` |
| Full Prisma migration replay on new PostgreSQL 16 database | **132/132** migrations successfully applied, 0 rolled back, 264 tables | `/opt/carepoint-v4/validation/v4-prisma-migrations-36e92aff-20261114.log` |
| Second independent synthetic DB for strict CI-pattern guards | Prisma migrations PASS again; no live database or default host PostgreSQL was targeted | `/opt/carepoint-v4/validation/v4-ci-pattern-postgres-migrations-36e92aff-20261114.log` |
| Six compiled API functional module smokes | **6/6 PASS** (dependents, questionnaire, provider capabilities, clinical profile, clinical audit metadata, health profile) | `/opt/carepoint-v4/validation/v4-six-compiled-api-domains-36e92aff-20261114.log` |
| Real isolated PostgreSQL / Prisma transaction invariants | **5/5 PASS** (migration count, one-winner assignment, unique financial ledger, rollback, dependent-context rotation) | `/opt/carepoint-v4/validation/v4-five-real-postgres-concurrency-suites-36e92aff-20261114.log` |
| ADM-02 genuine PostgreSQL source-method probes | 4/4 test files PASS, 12 synthetic cases; not HTTP UAT | Same real-PostgreSQL evidence log |
| Four Flutter Web offline release bundles | Independently re-hashed **24/24** required artifacts across Patient, Doctor, Provider and Transport Provider; embedded SHA exact, all PASS | `/opt/carepoint-v4/validation/v4-flutter-four-bundle-independent-sha256-36e92aff-20261114.log`; source artifacts were built separately and remain undeployed |
| Temporary private-network Flutter HTTP delivery | **12/12 GET+SHA-256 PASS**, index / bootstrap / main JavaScript of four apps; HTTP server removed after the checks | `/opt/carepoint-v4/validation/v4-four-flutter-internal-http-36e92aff-20261114-r2.log` |
| Exact-candidate Admin Next.js build | Next.js 16.3.8 production **Webpack build PASS**, including TypeScript, 97 static pages and build traces | `/opt/carepoint-v4/validation/v4-admin-next-webpack-build-36e92aff-20261114.log` |
| Temporary private-network Admin HTTP smoke | **4/4 PASS**: /login GET 200, /security GET 307, / GET 307, /patients GET 307; server removed | `/opt/carepoint-v4/validation/v4-admin-http-smoke-36e92aff-20261114.log` |
| 52/38-case UAT ledger for the new target | Independent snapshot created and checked against original source manifests: 52 NOT_RUN, 23 policy-independent NOT_RUN, 15 BLOCKED_POLICY, 0 new PASS | `docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json` |
| Active V4 API source identity | HTTP 200, **served SHA `e8f29e5effe125c8304f76b2cb67858e4c8e0cdd`**, not target SHA | `/opt/carepoint-v4/validation/v4-live-api-sha-readonly-20261114.log` |
| Exact-candidate Forgejo Actions | No official full-lane CI run attested at target SHA; prior 7/7 green run at another SHA is not transferable | Forgejo action_run read-only query; no PR/merge/dispatch triggered |

## Fail-closed boundaries

The target API **compiled** but was **not** established as a live, exact-SHA application HTTP service by these checks. An attempted isolated API startup through the available privileged execution interface was blocked by its safety control; no API container was created. Do not work around the safety control, reuse existing production credentials, or redirect the 52-case UAT to the older deployed API. The exact API/client endpoints, authenticated roles and real UI flows remain unverified. The Flutter bundle files also passed 12 private-network static HTTP hash checks. These probes do not establish an authenticated patient/doctor/provider session, fully rendered browser/device UAT, or integrated API connectivity.

The original risk-selection file targets a prior selection SHA (`57b5b667109e2972e59be18657b5996edf639ea4`) and is preserved unchanged. The new ledger explicitly records the new target SHA; no historical PASS was promoted or copied. **52 newly verified UAT PASS = 0** and `PRIMARY_READY=false`.

The exact-SHA Admin Next.js `--webpack` production build terminated with exit 0. A disposable internal-only HTTP server also returned the expected four anonymous-route response statuses. Neither result is an authenticated Admin/MFA workflow, nor evidence that the current installed Admin points to this SHA. Both temporary HTTP servers were removed after testing.

Initial laboratory failures were caused by copied Prisma-client ownership, an absent nested Next.js dependency and a private manifest access mode. Each was corrected **only in disposable copies** and the affected test was rerun to PASS; no production source, live application dependencies, existing containers or protected branches were modified.

The newly created PostgreSQL/Redis synthetic containers and their internal Docker network were explicitly stopped and removed after migration/invariant tests. Volatile synthetic credential files under `/run/cpv4-uat52-36e92` were deleted; the immutable source snapshot, compiled outputs, test scripts and evidence logs remain available. Cleanup evidence: `/opt/carepoint-v4/validation/v4-isolated-lab-cleanup-36e92aff-20261114.log`.

## Next tasks, in dependency order

1. Safely establish an exact-SHA API + frontends under an approved disposable, no-port-conflict test execution interface, with only newly generated synthetic credentials and a separately attested runtime identity.
2. Run positive Patient registration/login/OTP/logout and session revocation, with synthetic identities; then authenticated Admin/Doctor/Provider/Transport endpoints and browser/device scenarios.
3. Execute and retain per-case timestamped evidence for 52 selected UAT and 23 policy-independent negatives. Request decisions for 15 policy-dependent cases; retain FAIL/BLOCKED with details, never fabricate PASS.
4. Execute controlled exact-commit Forgejo `v4-test.yml` `workflow_dispatch` on the already isolated runner, with recorded child-container resource caps. Do not open a PR to main while unrelated PR-triggered workflows remain unbounded.
5. Keep V3, the current V4 pilot and all existing installations unchanged until explicit release approval.

**This is an integration checkpoint only, not clinical UAT, release approval or production acceptance.**
