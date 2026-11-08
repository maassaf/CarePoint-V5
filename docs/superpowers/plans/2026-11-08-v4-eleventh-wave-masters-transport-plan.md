# CarePoint V4 — Eleventh-wave implementation plan

Baseline `bf41064`, isolated linked candidate only. No deployment/push/merge/installs/live API or V3 changes.

## Task 1: Master-data backend invariants

1. Add NEW dependency-free Node 18 regression `services/api/scripts/v4-admin-master-data-invariants.test.mjs`. Execute extracted actual service bodies from `admin-master-data.module.ts` through bounded VM method extraction with mocked Prisma/audit; include create/update specialty and category active flags, string `"false"`/null/number rejects without writes, boolean true/false and omitted defaults, direct/descendant specialty parent cycles, unchanged/root/unrelated parent, malformed preexisting cyclic ancestry with visited guard. Tests must explicitly fail against baseline (RED).
2. Edit only `services/api/src/modules/admin-master-data/admin-master-data.module.ts`: strict active validation in create/update, no `Boolean(input.active)`; parent ancestor validation before specialty update. Preserve existing decorators, catalog routes, audit, labels/slug and soft deactivation.
3. GREEN, run existing clean Admin master-data source smokes, scoped diff check, independent review. Database race safety remains NOT_RUN. Commit only service and new regression.

## Task 2: Searchable transport healthcare picker

1. Add NEW dependency-free source-contract smoke `services/api/scripts/v4-transport-healthcare-search-picker-smoke.mjs` proving filtered API query, search controls, asynchronous pending/error/empty handling, no endpoint crossover, address-only validation and preserved Ground/Air rules. Require RED against old static picker.
2. Edit only `apps/patient-mobile/lib/patient_transport.dart`, using the existing healthcare-centers API query and a localized dialog search input/button (EN, ES, FR, AR). Ensure initial empty results still allow searching and manual origin/destination entry survives cancellation or failure. Avoid adding a new geocoding/route dependency.
3. GREEN, rerun clean `v2-transport-phase5-smoke.mjs` and selected related source contracts. No Dart/Flutter compilation available; explicitly mark UAT NOT_RUN. Independent source review then exact-path commit.

## Task 3: Integration and reporting

1. Root reruns the previous source/model regression selection plus both new tests. Never run a broad suite that touches restricted auth/workflow paths; do not access pre-existing dirty `.ci` files.
2. Check bounded committed diff and verify the same three pre-existing dirty paths remain excluded.
3. Independent whole-wave review; write English source-gate record with actual RED/GREEN, deferred safety designs, unsupported runtime and concurrent DB gates. No release/deployment claim.
