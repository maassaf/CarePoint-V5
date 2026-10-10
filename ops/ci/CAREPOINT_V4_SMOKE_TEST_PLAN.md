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

## 2026-10-10 — Real Forgejo 229-case CI proof and current-release UAT ledger

The complete manual smoke workflow was exercised in real Forgejo Actions using a temporary branch-only trigger, without changing the permanent reviewed-main workflow.

- Run #475, job #803, task #665, runner #10: ALL SUCCESS.
- Exact proof commit: 3b3ac474c7d05545b76dc6b073d36cf188e8cb0e.
- Annotated recovery tag: ci-proof/v4-full-smoke-229-20261010. The one-time CI branch and worktree were removed after the result and immutable tag were verified.
- The permanent .github/workflows/forgejo-v4-full-smoke-manual.yml stays manual-only and reviewed-main-only. The proof version changed only its one-time branch trigger, provenance guard and checkout label; source tests, compiled build commands and runtime test steps were unchanged.
- That successful job executed 115 source tests, 113 compiled tests and one Git-dependent security test: 229 PASS. The remaining 44 integration scripts are PENDING and have NOT been waived or counted as PASS.
- Machine-readable CI evidence: /opt/carepoint-v4/uat-ledger/evidence/V4-FORGEJO-FULL-SMOKE-RUN475-20261010.json.

UAT reconciliation: /opt/carepoint-v4/uat-ledger/UAT_PAGE_BY_PAGE.md contains 90 PASS rows in its historical ledger (6 environment, 22 Admin, 19 Patient, 12 Doctor, 12 Provider, 19 Transport), although an earlier report used 84/84. Neither figure certifies the deployed V4 release. A separate 90-case current-release NOT_STARTED ledger tied to release d312f4daadabc20edd412410f4df5ff874801b65 is now in /opt/carepoint-v4/uat-ledger/V4-CURRENT-RELEASE-UAT-BASELINE-20261010.json and .md. Authenticated UAT of the deployed release remains 0/90 until independently rerun. The previous 35/35 anonymous health, portal and TLS probes form separate technical evidence.

No V3 or V4 deploy, clinical database, shared CI runner configuration, service ports or active containers were changed. The PR remains unmerged pending explicit authorization.
