# CarePoint V4 — complete API regression and mandatory CI gate

**Date:** 2026-11-14. **Status:** ISOLATED CONTRACT VALIDATION PASS; OFFICIAL EXACT-REVISION FORGEJO ACTIONS AND CLINICAL UAT NOT YET EXECUTED.

## Candidate identity and scope

- Product source baseline: `36e92aff1e63195c8146eeabd7abab5c784ee774`.
- Review branch: `review/v4-uat-verification-20261114`; the updated smoke contract was first committed at `30c02aea5c057399cf09257befa6bac7a392944e`. Subsequent workflow changes remain documentation/CI/test-only until a new exact-review-branch commit is published.
- No running V3/V4 application, existing database, host port, protected branch, production security configuration, real payment provider or real patient data was modified.

## Root cause and correction: legacy Admin audit-pagination contract

The legacy API smoke script `services/api/scripts/v2-admin-queue-patient-admin-smoke.mjs` demanded the stale source expression `paginateItems(filteredEvents,eventPage,pageSize)`. The Admin component correctly clamps the requested page after filtering, using `safeEventPage=clampPage(eventPage,filteredEvents.length,pageSize)`.

The regression test now requires both the clamp and consistent use of `safeEventPage` by the event list **and** pagination control, and explicitly rejects the obsolete direct use of `eventPage`. The production Admin UI implementation was not changed. The focused smoke and the Admin-specific pagination tests passed.

## Executed evidence

| Verification | Observed result | Evidence, retained on VPS |
| --- | --- | --- |
| Complete API contract command | `npm --workspace @carepoint/api run test` **EXIT 0**: 128 named npm stages plus two direct commands; Node 22, no network, CPU/memory/PID/wall-time limits | `/opt/carepoint-v4/validation/v4-full-api-contract-tests-30c02aea-20261114-r3.log` |
| Mandatory source regression after workflow integration | **486/486 PASS, 0 failures, 0 skipped**, 35 versioned test files under Node 22 with cached offline dependencies | `/opt/carepoint-v4/validation/v4-source-35-files-api-ci-gate-20261114-node22-r2.log` |
| CI workflow anti-bypass coverage | **46/46 PASS** across four focused CI contract files; includes eight negative scenarios for the new complete API gate. These tests are *part of*, not additional to, the 486 above | `/opt/carepoint-v4/validation/v4-ci-workflow-four-test-files-20261114.log` |
| Admin workspace tests | **5/5 PASS** on the unchanged application implementation | `/opt/carepoint-v4/validation/v4-admin-node-tests-36e92aff-20261114.log` |
| Four Flutter Web applications | Four offline release bundles passed; 24/24 manifest hashes and 12/12 temporary private HTTP asset/hash checks; original source copy matches **222/222** versioned Flutter files from the baseline commit | `/opt/carepoint-v4/validation/v4-flutter-four-bundle-independent-sha256-36e92aff-20261114.log`, `v4-four-flutter-internal-http-36e92aff-20261114-r2.log` |
| Flutter Core and Patient identity widgets | **215/215 Flutter Core tests PASS** (prior log rechecked), plus **6/6** targeted Patient dependent/self context widget tests on the exact application source | `/home/mcpobserver/labs/carepoint-v4-uat52-fc2ed0e-20261113/logs/combined36e-flutter.log`, `/opt/carepoint-v4/validation/v4-patient-context-widget-36e92aff-20261114-r2.log` |
| Isolated PostgreSQL/Prisma | Two separate synthetic PostgreSQL 16 databases each replayed **132/132** migrations; 5/5 transaction invariants plus four actual source-method test files (12 ADM-02 synthetic scenarios) PASS | Previous exact-SHA isolated runtime checkpoint and corresponding `/opt/carepoint-v4/validation` logs |

These are source, unit, synthetic database and limited private HTTP asset/route verifications. None is a signed-off authenticated clinical UAT case.

## CI implementation

The `node-build` job in `.github/workflows/v4-test.yml` now has the mandatory stage:

```yaml
- name: Verify complete API contract regression suite
  env:
    NODE_ENV: test
  run: npm --workspace @carepoint/api test
```

The stage executes **after** `npm ci`, the source-only regression gate, dependency-ordered shared-package builds and the complete root application build; it executes **before** the six compiled domain-engine smoke scripts. A failed test fails the CI job. It does not use `continue-on-error`, an opt-out `if:` condition or an unscoped runner. Forgejo uses the repository-isolated `v4-ci-isolated` runner; the existing GitHub fallback is unchanged.

`.ci/v4-complete-api-contract-workflow.test.mjs` rejects missing/duplicated/soft-failing/disabled/reordered/wrong-workspace/unscoped versions of this mandatory gate, and is included in the 35-file source suite.

Existing source regressions for full build ordering, compiled-engine ordering and inventory count were updated to reflect the inserted mandatory step. The initial 15 source-test failures were due to obsolete adjacency/count assumptions; all affected tests were corrected **without removing or weakening the underlying required checks**, then the 486-test source suite passed.

## Reproducibility and limits

The complete API run used a new Git-archive-based review source snapshot and copied read-only dependency/build outputs from the earlier exact source compilation; there were no API runtime source changes between the baseline and the smoke patch. To satisfy the real C10 tracked-file security scanner, a **disposable local Git index** was created in the snapshot, matching exactly 1,999 tracked paths from the review checkout. This did not change the original repository or a protected branch.

An initial Flutter test execution failed because the test user's `~/.config` directory was root-owned; the retry used a private `XDG_CONFIG_HOME` within the existing synthetic laboratory and passed all six widget tests. No home-directory ownership or system-wide Flutter configuration was modified.

## Release and acceptance boundaries

- The CI workflow was updated in source, but **a Forgejo Actions run at the final new review head has not been observed**. No CI green status is claimed for the new commit until its complete job records are inspected.
- The running V4 API remains at a different served SHA, `e8f29e5effe125c8304f76b2cb67858e4c8e0cdd`, so authenticated exact-source release acceptance is blocked.
- The risk-selected UAT ledger remains **52 NOT_RUN / 0 verified new PASS**. The separate negative regression matrix remains **23 NOT_RUN** and **15 BLOCKED_POLICY**. None of these statuses is promoted by CI or synthetic testing.
- A PR to protected `main` remains blocked by unrelated unbounded PR-triggered workflows. No merge, deployment or cutover occurred.

## Next executable work

1. Obtain safe, authenticated `workflow_dispatch` against the final exact review SHA using the already scoped Forgejo runner, check every actual job and child-container cap, and record its immutable run ID.
2. Establish a properly authorized, newly isolated exact-SHA API/browser environment with *new synthetic-only identities* and no live port/database dependencies; do not bypass a platform safety refusal or reuse active V4.
3. Run and evidence all 52 selected and 23 policy-independent authenticated/visual negatives, including session/MFA/RBAC, clinical record access, transport/telemetry and finance invariants.
4. Request explicit clinical/administrative/financial policy decisions only for the 15 decision-dependent negatives and associated business gates. Do not declare `PRIMARY_READY` until every mandatory acceptance gate is satisfied.
