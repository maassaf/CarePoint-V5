# CarePoint V4 — Full Smoke Test Inventory and CI Plan

Prepared 2026-10-10; source baseline commit 0ffcb19fede500c8e0e39ef7ee1191492880ac2e.

## Coverage from isolated execution

| Lane | PASS | Pending |
| --- | ---: | ---: |
| Source-only Node 22, read-only, network disabled | 115 | 0 |
| Compiled Node 22, read-only, network disabled | 113 | 0 |
| C10 security gate with host Git toolchain | 1 | 0 |
| Real integration tests needing V4-controlled prerequisites | 0 | 44 |
| **TOTAL** | **229** | **44** |

Every one of 273 API smoke scripts is listed by filename, status and SHA-256 in ops/ci/V4_SMOKE_COVERAGE.json. The inventory check fails on missing, newly added, or modified tests until source evidence is recaptured. The reproducible runner has self-test, source-only, compiled and host-Git modes.

This does not certify a deployed patient workflow, authenticated UAT, native iOS, payment integrations or medical transport E2E.

## Outstanding integration scripts — explicit backlog

| Smoke script | Missing prerequisites (static hints) |
| --- | --- |
| admin-b1-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b2-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b3-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b4-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b5-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b6-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b7-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b8-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| admin-b9-smoke.mjs | credentials-or-environment |
| doctor-d1-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| doctor-d2-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| other-provider-o1-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| other-provider-o2-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| patient-p1-smoke.mjs | credentials-or-environment, live-http |
| r6-adversarial-authorization-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| r6-privileged-mfa-policy-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| r9-provider-credential-validity-live-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| release1-appointment-reminders-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| release1-data-governance-lifecycle-smoke.mjs | credentials-or-environment, database-and-compiled-runtime |
| release1-scheduling-context-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| release1-web05-clinical-workspace-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice10-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice1010-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice1011-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice1012-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice1013-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice103-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice104-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice105-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice106-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice107-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice108-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice109-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice2-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice3-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice31-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice4-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice5-smoke.mjs | requires-integration-review |
| slice51-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice6-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice62-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice7-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice8-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |
| slice9-smoke.mjs | credentials-or-environment, database-and-compiled-runtime, live-http |

Static prerequisite hints are not confirmed root causes. Each of these 44 has been attempted in a disconnected sandbox but did not pass; none is silently excluded. Execute them against V4-only synthetic accounts, isolated test databases and approved service mocks; never reuse or modify V3 data.

## Release and CI separation

Run the extended source and compiled sweeps manually only after the source is reviewed in Forgejo main. The mandatory lightweight PR gate remains small, and checks the full inventory for completeness. Current release authenticated UAT is still pending; 84 historical UAT PASS refers to a different SHA. A real macOS runner is required for the original iOS suite.
