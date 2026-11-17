# CarePoint-V4 PR #55 CI preflight remediation (isolated)

## Provenance and safety

- Proposed fix branch: `fix/v4-f3-ci-preflight-20261118`.
- Baseline SHA: `afb3c8fac2b21a2c766f6de000c9de77a8fa7d8c`, the unmerged integrated F3 security/CI candidate.
- Original clinical candidate `f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e` remains unchanged and independently deployed in its private lab.
- Draft PR #55 was **closed, not merged**, after the repository's conservative PR fanout preflight revealed unapproved shared/external write-capable workflows. Closing the PR does not independently prove all queued actions were canceled.
- No active CarePoint-V3/V4 clinical deployments, database schemas, identity settings, or production secrets are changed.

## Diagnosed failures

1. Forgejo Actions `v4-test.yml` node-build accepted the exact candidate and completed `npm ci`, but the source regression suite failed 1 of 467 cases: `.ci/v4-forgejo-pr-preflight.mjs` imported `js-yaml` and `minimatch` without declaring either dependency in the locked root package manifest.
2. Forgejo Actions `availability-journeys-postgres.yml` migrated a dedicated synthetic PostgreSQL service successfully. Two F2/F3 tests then rejected the `postgres` service hostname because the old fixture allowed only `127.0.0.1` and `localhost`.

## Changes

- Declare exact root development dependencies `js-yaml@5.5.0` and `minimatch@11.0.9`; use the supported `minimatch` named export from CommonJS.
- Update the audited `package-lock.json` and the Phase C2 canonical digest.
- Extract a fail-closed `assertF3SyntheticDatabaseTarget()` helper. Existing loopback synthetic tests remain valid. The `postgres:5432` service alias is accepted only when `NODE_ENV=test`, the F3 fixture marker and a separate explicit disposable CI confirmation are present, the database path is exactly `/carepoint_f3_test`, the user is `carepoint`, and `CI=true`. Other endpoints remain forbidden.
- Add isolated guard unit tests and a workflow step before PostgreSQL acceptance.

## Verified evidence

- Exact dependency lock regeneration: PASS; 301 locked packages. SHA-256 of private log: `a909d4d897bcdf41b0ecb9596ab27719db796549a25a093d61df6fba4043b0ba`.
- NPM advisory audit on updated lock: PASS, zero vulnerabilities of any severity. Evidence SHA-256: `332091f98e2dc6f6fe96c9808cf681225474004e3238c2a8353e28601a61670e`.
- Pure unit tests for synthetic DB host guard: **13/13 PASS**. Evidence SHA-256: `780d05c963c39fba9fcb9bdf92d069846cc9ca8f5d516ff411223784a922f94d`.
- Original conservative Forgejo preflight tests: **12/12 PASS**, including the explicit fail-closed test that denies automatically approving PR fanout. Evidence SHA-256: `e1ad82cee6ae7989224a2406e45aae9f7399f7dbfbc74c1b6101f9bbb96cbb63`.
- Clean `npm ci --ignore-scripts --include=dev` command: PASS and 268 packages installed. Evidence log: `/opt/carepoint-v4/validation/v4-f3-ci-preflight-clean-npm-ci-20261118.log`; the wrapper's subsequent inline import check had a quoting error, not an install failure.
- Corrected independent import check: PASS. Evidence SHA-256: `eb77b23ae5c10cfd75957820dc9daa769864082165243cba7d4bb6e7ac38e9b0`.
- Canonical npm lock now records `4b874a3f5a69d2b1fef96717704d44d42073e3d06fa57d6c4cd51853271366a3`.

## Additional completed validation

- Full V4 source-only regression suite: **478/478 PASS**, with zero failures. Retained log SHA-256: `713d58eb2bcb7934113c15037ab3d45059f13a78a30e30f35655840d1da30233`.
- Committed Phase C2 dependency graph: **PASS**, 301 packages; canonical SHA-256 `4b874a3f5a69d2b1fef96717704d44d42073e3d06fa57d6c4cd51853271366a3`.
- The exact fix branch has zero statically matched automatic `push` workflows, so publication does not intentionally launch another large PR run.

## Remaining gates

- Repeat the source regression suite and Phase C2 after any merge or dependency change, then perform a bounded real-PostgreSQL CI integration on a disposable database before approving the fix.
- Independently review and integrate the fix with the combined candidate, then run **bounded, explicitly approved** Forgejo CI. Never infer authorization from a green synthetic smoke test or a draft PR.
- Attest runner resource limits and the absence of unintended publishing effects before reopening a PR that triggers the full workflow fanout.
- The original canonical clinical UAT acceptance remains **0/52 independently verified PASS** and `PRIMARY_READY=false`.
