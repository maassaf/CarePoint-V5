# CarePoint V4 — consolidated development closure checkpoint

**Date:** 2026-11-12 (Asia/Beirut)
**Source candidate:** candidate/v4-source-security-ci-20261112
**Verified source SHA:** 45eae4a5ec9de2c2464b05671b0030dad6581f2a
**Protected main/desarrollo observed:** c0cbd542882038e17be2cd075f92df1b515450a2
**Release state: NOT_READY.** Source checks are not live clinical UAT.

| Finding | Implemented or staged source remedy | Pending release gate |
| --- | --- | --- |
| SEC-01 | Transport discovery redaction and assigned-job audit (03682eb); 9 focused tests | Authenticated HTTP/privacy review |
| SEC-02 | Atomic dependent context rotation; revoked tombstones (cd262e3); 13 tests | PostgreSQL transaction/refresh race |
| SEC-03 | Doctor-facility decision policy only (7cefabe); 14 tests | Facility schema/route integration and multi-facility UAT |
| SEC-04 | Prior transport GPS readiness/disposal fixes staged (010ca79,922ba7c) | Flutter session-generation and telemetry UAT |
| SEC-05 | Clinical logout revocation and failure warning (e156994); 9 tests | Browser/HTTP remote session revocation |
| SEC-06 | Patient context remount and stale-response fence (b07d45b); 11 tests | Flutter lock regeneration, analyzer, six widget tests |
| SEC-07 | Interim self-only questionnaire guard (db1d0fe); 9 tests | Dependent scope decision and HTTP/UAT |
| ADM-01 | Inactive category operational badge (c457e88); 9 tests | Actual Admin and provider permission UAT |
| ADM-02 | Unit-status-only mandatory CI source gate (1739349) | Nest/Prisma negative HTTP tests |
| FIN-01 | Unverified PSP refund status fail-closed policy and CI (4e5635a) | Authoritative PSP status, once-only settlement, durable ledger |
| TRN-01 | Transaction-local provider/category/credential/unit readiness (cb004bc); 10 tests | Crew/unit overlap reservation and concurrency |
| CI | Postinstall multi-domain source gate (45eae4a) | Real Forgejo Node22 Actions run |

Additional open work: ADM-03 professional CRUD deletion and patient
retention policy; ART-01 filesystem symlink safety; transport route
preview and full emergency/air dispatch UAT; clinical FHIR guard tests
pinned to Node 22.11.0; heterogeneous facility provenance; and
remaining service-level functional and visual UAT.

## Verified isolated source checks

- New 15-file source CLI: 249/249 PASS, 0 FAIL.
- Independent Admin/Patient/API source regressions: 105/105 PASS.
- Combined 354/354 are **source-only** checks, not 354 clinical cases
  or a project completion percentage.
- 38 separate negative regression specifications remain NOT_RUN.
- Historical 52-case live UAT and PRIMARY_READY remain NOT_ESTABLISHED.
- No actual Forgejo Actions Node22 workflow execution was verified.

## Runtime and decisions still required

The bounded observer has Node 18/npm 9; the application requires
Node 22/npm >=10. Flutter is unavailable and the current SSH identity
cannot access Docker. Existing VPS CPU load is high. No SDK installs
or container downloads occurred. Need a resource-bounded isolated
Node22/Flutter/Prisma/PostgreSQL test environment before real
compilation, migration, browser and clinical UAT. Patient pubspec.lock
needs actual SDK regeneration after staged Flutter test dependencies.

A clinical decision is still required on dependent questionnaires:
the conservative interim fix intentionally blocks them. Transport
resource scheduling must define the allowed booking overlap, unit
availability and required crew capacity. Patient deletion semantics
must respect an approved retention policy.

All work remains on isolated development branches. No .env, secrets,
live patient data, V3, deployed services, databases, ports, protected
main or desarrollo were changed.


## Follow-up: bounded live-toolchain validation on 2026-11-12

The environment-blocked assessment above is retained as the *earlier snapshot*
and must not be read as the current state. The approved isolated runtime has
since been established without changing system Node, V3 or live databases.
See `docs/testing/CAREPOINT_V4_ISOLATED_RUNTIME_LAB_2026-11-12.md` for
recorded evidence and the post-checkpoint release boundaries.

- Node 22.23.5 / npm 10.9.9 with verified official checksum: **PASS**;
  `npm ci`, Prisma generation, API TypeScript check and Nest build: **PASS**.
- Full Admin Next.js production build and its scripted unit checks: **PASS**.
- Full ordered Node shared-package and `npm run build` workspace compile:
  **PASS**, followed by six compiled API domain smoke scripts **PASS**.
- Isolated Admin HTTP smoke: `/login` **200**, `/security` and `/`
  **307**; no real login or backend credentials, server stopped afterward.
- Native Flutter 3.47.2 / Dart 3.13.2: verified; pub resolution and
  `flutter analyze` across **all four apps: PASS with no issues**.
  All four Patient, Doctor, Provider and Transport Provider staging
  JavaScript Web release bundles: **PASS**, with bounded local
  WebAssembly dry-run disabled; exact compiled SHA/API base checked.
  Full CI/default WebAssembly diagnostic remains unverified.
- Patient Flutter context-switch widget tests: **6/6 PASS**, testing real
  widget lifecycle against mocked HTTP calls. No clinical UAT implied.
- Two disposable PostgreSQL 16 labs: all **132** Prisma migrations applied;
  second lab ran the committed synthetic transaction probe **5/5 PASS**.
  Both labs and their synthetic secrets were removed.
- ART-01 local artifact path hardened; real filesystem negatives **10/10
  PASS**. Legacy transport phases 16, 19 and 21 source assertions were
  updated to forbid the unsafe calls and each script passed.
- Final candidate mandatory source regression bundle: **24 files,
  334/334 PASS**, all source/synthetic, **not** 334 clinical/UAT cases.
  Node CI now builds internal workspaces before dependent applications
  and requires six compiled API engine smokes; Flutter CI validates
  the exact source SHA and synthetic staging API in each release bundle.
- The CI now mandates source safety checks, Patient widget tests and
  synthetic real-PostgreSQL serializable invariants. No exact-candidate
  Forgejo Actions job has been independently confirmed.

The published candidate `75e630043b8a6bda89e0e0c56ed75f8c4b3a7786`
also passed the mandatory 24-file source suite again (**332/332 PASS**).
Read-only tests of the **existing** V4 test stack confirmed API health
(200), five frontend entrypoints (200) and **8/8 unauthorized API GET
requests rejected with 401**. The V4 control checkout is at an earlier
main commit; running container image SHAs have **not** been established
as the candidate. These checks are not 38-case negative UAT or clinical
end-to-end acceptance.

The newer Flutter matrix safety configuration (`max-parallel: 1`)
passed **334/334** mandatory source/synthetic checks, including negative
tests preventing restoration of four concurrent Flutter builds on the
shared VPS. It still does not impose per-job memory caps or prove a live
Forgejo Actions execution.

The **38 negative specification cases**, **52 live UAT cases**,
production PSP/clinical integration and **PRIMARY_READY** remain unapproved.
