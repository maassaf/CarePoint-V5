# CarePoint V4 eighth-wave execution plan

Baseline: isolated candidate SHA `7bf4625`; no modifications to pre-existing dirty test or ledger files.

## Task 1 — Observation metadata/status contract (API)

1. Introduce a new dependency-free regression under `services/api/scripts/` that executes the bounded real `updateMetric` method body with controlled Prisma/exception stubs using Node's built-ins, and checks the source/DTO contract. Exercise own `active` values including true, false, `"false"`, null and undefined, malformed payloads, valid metadata normalization, no status property in update data, missing metric, and referenced-code conflict.
2. Run the new regression against unchanged source. Require RED specifically from the absent guard or existing coercion.
3. Change only `services/api/src/modules/observation/observation.service.ts`: remove `active?: boolean` from `UpdateMetricInput`, validate `details` before DB, route all metadata field access through `details`, remove `active` update projection.
4. Rerun the new regression and existing clean clinical-metrics smokes. No DB migrations or live calls.
5. Commit only the new script and service file, after an independent review.

## Task 2 — Patient chart failed-snapshot rendering (Flutter)

1. Introduce a new source-only smoke under `services/api/scripts/` anchoring the `_vitalsChartCard()` branch order and exact failed-snapshot guard. Require RED against the baseline.
2. Update `apps/patient-mobile/lib/patient_home.dart` to insert a suppression branch after pending spinner and before catalog-empty.
3. Narrowly update the existing clean `v4-patient-home-chart-snapshot-loading-smoke.mjs` structural assertion to account for the inserted branch, retaining every existing ownership and loading assertion.
4. Run the new and existing patient chart/history/error source smokes. Do not treat them as Flutter runtime tests.
5. Commit only the three approved paths after independent review.

## Task 3 — Integration and reporting

1. Verify exact commit path sets; exclude the three pre-existing dirty files and denied workflow/auth smoke paths.
2. Rerun focused source-only checks with Node 18, provide actual exit statuses; check committed diff whitespace.
3. Independent reviewer assesses both fixes, test intent, scope and known remaining risks.
4. Summarize completed source changes, uncovered defects deferred, runnable UAT backlog and explicit NOT_RUN gates. No push, deploy, protected-branch changes, or live data regeneration.
