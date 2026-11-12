# CarePoint-V4 isolated candidate integration — 2026-11-13

**Status: TEST CANDIDATE ONLY / NOT_RELEASE_READY.** The purpose of this
checkpoint is to distinguish exact-commit Forgejo CI, isolated database
proofs and pre-existing deployed V4 authorization from unperformed clinical
acceptance. This branch MUST NOT be merged to main or deployed by default.

## Verified exact-commit CI before integration

Forgejo Actions workflow `v4-test.yml` run **1216** completed **7/7 jobs PASS**
on **403c309f55d35975d50b7b20fe4e77f29b414961**, including Node and
four sequential Flutter web builds, staging contract and real-PostgreSQL
synthetic runtime jobs. Earlier run 1215 on `47bd9d2` and run 1214 on
`e90df0b` also completed 7/7 PASS. These runs do not certify later commits.

## Newly integrated changes (require a NEW exact-commit CI)

- `dc2e973`: clinical observation type code immutability coordinates type
  renames and first-version creation with the **same parameterized parent
  row lock** inside serializable transactions; bounded retries and negative
  mutation checks remain. This supersedes an insufficient serializable-only
  attempt rejected by a real PostgreSQL test. Independent isolated evidence:
  **432/432** source tests over 30 files, TypeScript typecheck EXIT 0,
  **5/5** PostgreSQL metric-code race and **5/5** PostgreSQL metric-version
  allocation cases; 132 migrations in the disposable test database.
- `3e60625` (integrated by cherry-pick): opt-in **read-only anonymous** V4
  loopback authorization probe. The actual deployed V4 endpoint returned
  **200** on health and **401** on eight separate sensitive GET routes on
  2026-11-12 UTC. Its **16/16** mocked/guard tests passed. The deployed
  container SHA is **NOT_ATTESTED**; this is not exact candidate HTTP UAT.
- Mandatory source regression suite now includes the anonymous sentinel's
  synthetic/target-safety unit test, taking the suite from 30 to 31 files.
  The CI does **not** run HTTP probes against pre-existing deployments.

## Release gates and non-decisions

- **38 distinct negative acceptance cases** in the versioned matrix:
  **23 cases do not require an initial policy decision**, **15 do require
  policy approval**. The entire 38-case matrix is still **NOT_RUN** or
  **BLOCKED_POLICY** until each case has timestamped exact-revision
  evidence. CI source/mocked tests are not substitutes.
- Historical **52-case live/visual UAT** remains NOT_ESTABLISHED, including
  authenticated role checks, admin actions, doctors/provider/patient flows,
  clinical/finance integration, sessions and transport operations.
- Clinical dependent questionnaire scope, administrative delete/retention
  policy, transport unit/crew reservation policy, authoritative PSP refund
  reconciliation, and cross-facility clinical provenance remain product,
  medical, financial or policy decisions requiring approval.
- The PR-to-`main` preflight remains blocked because the repository's
  general Forgejo workflow/runner fanout is not restricted to the bounded
  isolated test runner; a manually dispatched isolated workflow does not
  authorize unrestricted PR jobs.
- `PRIMARY_READY` is **NOT_ESTABLISHED**. No deployment or cutover is
  authorized by any of the tests described here.

## Preservation and privacy requirements

`main` and `desarrollo` remain at `c0cbd542882038e17be2cd075f92df1b515450a2`.
The recovery tag `candidate-12112026` remains at
`3948a0cd1471ddac43f532a1d1a1e5c419e7fb57`. Protect both V3 and V4
existing services, ports and databases, all other VPS projects, and do not
version `.env`, credentials, PHI or PSP secrets. Use synthetic data and
bounded runners; never label tests or UAT PASS without matching evidence.
