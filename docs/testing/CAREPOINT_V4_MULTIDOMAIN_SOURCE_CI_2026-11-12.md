# CarePoint V4 — Mandatory multi-domain source regression CI

**Checkpoint:** 2026-11-12
**Branch:** `candidate/v4-source-security-ci-20261112`
**Base:** `db1d0fe` (unreleased cumulative V4 source candidate)
**Status:** OFFLINE_SOURCE_GATE_PASS; FORGEJO_RUN/BUILD/UAT NOT_VERIFIED.

## Change

Added `.ci/v4-source-regression-suite.mjs`, a dependency-free CLI
orchestrator with an explicit manifest of **15 named tests**. It uses
the repository's Node runtime and sequential low-concurrency
`node --test`, checks that every named test is present, rejects
inventory drift and returns nonzero when any child check fails.
Output is explicitly marked `sourceOnly=true` and
`clinicalUatExecuted=false`.

Added an unconditional step to the `node-build` job in
`.github/workflows/v4-test.yml`, **after** `npm ci` so the
repository's actual TypeScript compiler is available and **before**
`npm run build`. The preceding pre-install gates (branch policy,
negative matrix integrity, ADM-02 and fail-closed refund status
policy) remain unchanged.

Added `.ci/v4-source-regression-workflow.test.mjs`: executable tests
verify the step appears once, with the exact command, in the
required order, cannot be ignored/skipped, and that the manifest
cannot silently omit, duplicate or substitute critical tests.
The manifest includes source checks for SEC-01, SEC-02, SEC-05,
SEC-06, SEC-07, ADM-01/02, TRN-01, transport disposal,
provider facility policy, negative matrix, refunds and CI wiring.

## Bounded evidence

- RED before wiring: 1/10 workflow tests passed; missing step and
  bypass-mutation controls exposed the absence.
- GREEN after wiring: 10/10 passed.
- Exact standalone launcher:
  `node .ci/v4-source-regression-suite.mjs` under the local cached
  TypeScript compiler produced **249/249 PASS**, zero failed,
  `V4_SOURCE_REGRESSION_PASS files=15 sourceOnly=true
  clinicalUatExecuted=false`.
- Independent Admin/Patient/API source smoke suite: **105/105 PASS**.
- Combined count: **354/354 source-only tests**, not authenticated,
  clinical or live UAT cases.
- Standalone source-integrity gates for ADM-02, 38 negative-regression
  specifications and PR policy: PASS.
- Git whitespace check: PASS.

## Confidence boundary

Local SSH observer Node 18.19.1 does not meet the project
Node 22/npm >=10 requirement. The launcher was only exercised using
an explicitly cached TypeScript compiler; **real Forgejo Actions
Node 22 execution, npm ci, full build/typecheck, PostgreSQL, Flutter
and authenticated end-to-end UAT remain NOT_RUN/unverified**.
The 38 negative-regression specification cases are still unexecuted.

The cumulative branch still includes the earlier SEC-06 Flutter
`pubspec.yaml` change whose lockfile requires legitimate
Flutter `pub get`/lock regeneration before release.
SEC-03 facility policy remains unwired to routes; FIN-01
PSP settlement remains unimplemented; TRN-01 crew/overlap policy
and SEC-04 session-generation telemetry need runtime verification;
SEC-07 currently denies dependent questionnaires pending clinical
scope decision. No `PRIMARY_READY` or launch approval.

No .env/secrets, production data, V3, deployed services,
ports or protected main/desarrollo branches were changed.
