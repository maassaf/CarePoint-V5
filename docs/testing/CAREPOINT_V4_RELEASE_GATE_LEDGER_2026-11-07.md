# CarePoint V4 — Candidate Release Gate Ledger

**Checkpoint:** 2026-11-07 (Asia/Beirut)
**Status:** DEVELOPMENT CANDIDATE — NOT RELEASE ACCEPTED
**Git candidate:** `candidate/v4-ci-admin-otp-catalog-20261107`
**Last verified code SHA before this ledger:** `bf4dfb6435df514298e6b74b8f90079b37a2eacc`
**Trusted base:** `c0cbd542882038e17be2cd075f92df1b515450a2`
**New commit author policy:** `NetCTC <netctc@gmail.com>`

This ledger distinguishes a source contract, a simulated offline test, an actual
runtime/UAT result, and a withheld execution. It is not a declaration that the
clinical platform, any individual application, or a release is accepted.
Original isolated branches and V3 must remain untouched. Never run a rich-data
reset against shared, pilot, or production databases.

## Source-review provenance

Four independent, **read-only** code reviews were performed on 2026-11-07
through the authorized VPS SSH Gateway against the candidate worktree at
`bf4dfb6`. Their conclusions below are **source-level hypotheses and gaps**,
not reproducible exploits, production incident reports, or completed UAT.
Separate historical WIP test runs referenced in gates G-04 through G-09
were reported in earlier work and were not repeated by these four reviews.

| Workstream | Representative paths inspected | Findings recorded |
| --- | --- | --- |
| Provider facility/security | `services/api/src/security/api-security.module.ts`, `services/api/src/modules/orders/orders.service.ts`, RPM alert service and Admin clinical logout route | SEC-03, SEC-05 |
| Patient Home/context | `apps/patient-mobile/lib/main.dart`, Patient Home, Profile and questionnaire widgets | SEC-06; Home feature source coverage and Profile placement gap |
| Transport dispatch/privacy | `services/api/src/modules/transport/transport.module.ts`, transport resource/smart-dispatch modules, transport mobile workspace | SEC-01, SEC-04, TRN-01; route preview/assignment UAT gaps |
| Admin credential/masters | Admin provider administration module, operational credential guard, observation service | ADM-01, ADM-02, ADM-03; credential/license source coverage |

The reviews did not modify repositories or exercise authenticated multi-role
network calls; live exposure and severity require isolated negative tests to
confirm. Provisional safety findings remain release-promotion blockers pending
security triage and must be escalated without waiting for an exploit.

Two follow-up **read-only source traces** on this candidate at `ad76a1d`
confirmed the SEC-01 request/permission/serialization path and SEC-02 session
rotation/context-key path, plus a distinct questionnaire patient-binding gap.
They did not call live endpoints or establish production exposure.

## Evidence vocabulary

| State | Meaning |
| --- | --- |
| SOURCE_REVIEWED | Implementation or policy inspected; no runtime behavior established. |
| OFFLINE_PASS | Named command finished successfully in a source-level check at this checkpoint; its test level is stated. |
| HISTORICAL_REPORTED | Prior source-only check or count was reported; original command/log/build is not independently reproduced by this checkpoint. This is **not** a current PASS. |
| NOT_RUN | No execution evidence, or an attempted run was explicitly denied. |
| BLOCKED | Prerequisite/authorization/capacity missing; not an observed application failure. |
| RUNTIME_PASS | Requires reproducible execution on the specified build/environment with evidence; none is granted by this ledger. |
| UAT_PASS | Requires tester, timestamp, exact candidate build, expected/actual result, and inspectable evidence; none is granted by this ledger. |

## Candidate verification ledger

| Gate | Evidence on 2026-11-07 | Status and limitation |
| --- | --- | --- |
| G-01 source integration | Prior Git blob comparison reported 14 source files equivalent to the two candidate branches at `e8c6fbc`; one later Admin package-script file changed at `bf4dfb6`. | HISTORICAL_REPORTED source equivalence; no build, current full recheck NOT_RUN. |
| G-02 CI trigger contracts | `node .ci/integrated-test-version-contract.mjs` and `node .ci/v4-test-pr-branch-contract.mjs` exited 0 on `bf4dfb6`, Node 18.19.1. | OFFLINE_PASS for source policy only; actual Forgejo Actions/Node 22 NOT_RUN. |
| G-03 Admin smoke wiring | Root workspace test chain reaches `apps/admin`; Admin test invokes `v4:security-audit-stream`. Prior RED before script wiring and GREEN after; current `node -e` assertion confirmed wiring. | OFFLINE_PASS for current assertion only; rendering/browser and full npm suite NOT_RUN. |
| G-04 Admin layout | Original isolated Admin branch source smoke was reported as 4/4 pass. | HISTORICAL_REPORTED source patterns; combined candidate execution NOT_RUN. |
| G-05 registration OTP | Original isolated OTP branch source smoke was reported as 6/6 pass. | HISTORICAL_REPORTED; actual display/SMS/non-leak HTTP UAT NOT_RUN. |
| G-06 synthetic catalogs | Original catalog branch source smokes were reported as 12/12 pass. Candidate source contains 74 specialties, 70 categories, 24 units, 30 metric types; default loops target 300 patients, 148 active doctors, 140 active other providers plus pending cohorts. | HISTORICAL_REPORTED/source-reviewed; disposable PostgreSQL bootstrap and persisted counts NOT_RUN. |
| G-07 finance refund | Separate WIP workstream reported 9/9 source-extracted in-memory tests. | HISTORICAL_REPORTED for separate WIP branch only; PostgreSQL/PSP recovery NOT_RUN. |
| G-08 transport | Six source-only transport contract scripts were reported passing on separate WIP branch. | HISTORICAL_REPORTED for source assertions only; mobile/API GPS, dispatch and privacy UAT NOT_RUN. |
| G-09 UAT planning | Separate earlier professional acceptance planning workstream reported 5/5 offline matrix tests and 36 modality/financial/decision rows. No corresponding tracked matrix was identified in this candidate checkout. | HISTORICAL_REPORTED external planning artifact, not 36 executed cases or a candidate gate. |
| G-10 R7 release UAT | Contract defines 65 cases: Patient 18, Doctor 14, Other 9, Admin 11, Cross 12, WEB-05 1. | NOT_RUN for release acceptance; `--self-test` execution was denied by approval review and was not retried. |
| G-11 MED-T04 | Earlier external UAT workstream reported ten financial scenario steps; clinical steps 11–15 require visual, media, end-session, audit and multi-service reconciliation evidence. This checkpoint did not locate a tracked scenario artifact in the candidate. | Clinical UAT NOT_RUN/UNVERIFIED here; no clinical PASS inferred. |

The companion negative regression specification at
`docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md`
defines **38 unexecuted** transport, patient context, clinical-master and
financial cases. The matrix records `NOT_RUN` or `BLOCKED_POLICY`, never a
runtime/clinical PASS; approved policy decisions and an isolated runner are
required before execution.

The source-only integrity gate is
`node .ci/v4-negative-regression-matrix-contract.mjs`, with its behavioral
suite at `.ci/v4-negative-regression-matrix-contract.test.mjs` and independent
inventory at `docs/testing/v4-negative-regression-inventory.json`. The V4
`node-build` workflow now invokes it immediately after the PR branch-policy
contract and before `npm ci`. `SPEC_CONTRACT_PASS` establishes document and
inventory integrity only: `humanUatExecuted=false` and
`productionAcceptance=false`. All 38 cases remain unexecuted; no clinical,
financial, runtime/UAT or release PASS is granted. Actual Forgejo Actions
execution of this step is NOT_RUN/unverified. Full npm/Flutter/PostgreSQL
integration remains NOT_RUN because the observer runtime/resources are
incompatible or unavailable (ENV-01 through ENV-03).

## Open safety and functional findings (source-derived, not exploited)

| ID | Priority | Observation and trace | Required negative/behavioral acceptance |
| --- | --- | --- | --- |
| SEC-01 | P0 provisional | Source-confirmed: authenticated, credential-eligible same-mode transport providers receive unassigned future requests containing patient name, phone, exact origin/destination and callback (`transport.module.ts:173–180,289–321`). The mobile available card shows name/exact location; phone is received but not shown. No discovery-specific redaction or consent check is used. **Not** an anonymous access claim. | Specify permitted preassignment discovery fields; assert raw JSON redacts patient identifiers, names, contact and exact location until a policy-authorized assignment. Verify A/B acceptance race and loser isolation. |
| SEC-02 | P1 | Source-confirmed: refresh replaces the session ID without migrating the session-keyed dependent selection; missing selection defaults to SELF (`persistent-auth.service.ts:673–722`, `dependents.service.ts:69–96`). Flutter auto-retries the same request on 401 and may retain the dependent banner (`carepoint_api.dart:1046–1109`). Wrong-patient writes remain untested, not asserted as exploited. | A contextual read/write refreshed under dependent D must remain D after authority revalidation **or fail closed** with no silent SELF replay; cover revoked dependent authority. |
| SEC-03 | P1 | Provider domain RBAC checks professional/relationship but reviewed orders, prescriptions, RPM models and guard lack facility provenance (`orders.service.ts`, `rpm-alert.service.ts`, Prisma schemas). | Same provider/patient across facilities A/B: listing, creation, actions and analytics must enforce the selected authorized facility. |
| SEC-04 | P1 | Transport GPS start/stop awaits can outlive disposal/sign-out; the first pre-start captured timestamp may be accepted but hidden. Reused session identity complicates stale heartbeat separation (`transport_workspace.dart`, `transport-telemetry.module.ts`). | Single-flight owner generation, no timer resurrection, no cross-generation telemetry, first eligible heartbeat visible. |
| SEC-05 | P1 | Clinical browser logout clears cookies even when server-side revocation fails (`apps/admin/lib/clinical-auth.ts`, clinical logout route). | With expired access but live refresh, logout must invalidate the server session or surface a truthful failure. |
| SEC-06 | P1 provisional | Health/questionnaire widgets in persistent `IndexedStack` are not keyed/reloaded after SELF/dependent switch and only load during `initState`; late responses can retain prior context (`main.dart:471–524`, `patient_health_overview.dart:38–64`, `questionnaire_requests.dart:185–218`). | Synthetic SELF/D switching immediately invalidates old cards/actions and rejects late old-context responses; test both directions. |
| SEC-07 | P1 scope decision | Questionnaire backend `requirePatient()` selects by account ID, not effective patient context (`questionnaire.service.ts:715–722`); actions can therefore be SELF-bound under a DEPENDENT shell banner. This is **not** a demonstrated cross-account bypass. | Explicitly decide whether dependent questionnaires are supported. If not, show disabled/restricted context and block mutation; if yes, bind patient identity and enforce authority on status, due, no-changes and submit. |
| FIN-01 | P1 | Existing PENDING refund idempotency key returns immediately; PSP success/timeout can leave an unreconciled reserved refund. PSP authoritative retrieval is not implemented (`billing.service.ts`, `payment-gateway.service.ts`). | Crash-window recovery with authoritative PSP result, no double refund, once-only ledger/invoice settlement. |
| TRN-01 | P1 | Dispatch recommendation/readiness may not be rechecked at final assignment; unit equipment, crew and overlapping booking capability checks differ by path. | Stale/under-equipped provider recommendations and manual assignment must be rejected at authoritative assignment. |
| ADM-01 | P1 | Inactive provider category can be reported operational in Admin while the central credential guard denies it (`admin-provider-administration.module.ts`). | Admin operational badge must agree with actual guard for inactive category and expired license. |
| ADM-02 | P1 | Generic unit update accepts `active:false` without the active-observation-version guard used by dedicated deactivation (`observation.service.ts`). | Both unit update and status endpoints reject deactivation of units used by active metric versions. |
| ADM-03 | P2 | Professional Admin create/delete and literal patient hard-delete are not provided by inspected administration endpoints; archive/soft-delete exists. | Resolve approved CRUD semantics, retention policy and UAT acceptance before claiming complete CRUD. |
| ART-01 | P2 conditional | Local transport report storage follows symlinks under a predictable temporary root; grant validation and integrity checks precede response. | Isolated filesystem behavior: reject malicious leaf/root symlinks without external sentinel changes; do not claim unauthenticated disclosure. |

Other documented gaps: metric/unit audit history is uneven; Patient questionnaire is under Health rather than Profile; vitals order/appointment timezone edge cases and transport pre-assignment route-preview UI require UAT.

## Environment and publication blockers

| Blocker | Verified fact | Exit condition |
| --- | --- | --- |
| ENV-01 | VPS observer has Node 18.19.1/npm 9.2.0; project requires Node >=22.11 and <25, and npm >=10; Flutter unavailable. | Independent approved compatible Node 22/npm 10.9.2 and Flutter 3.47.2 runner, exact SHA and bounded suites. |
| ENV-02 | VPS root disk approximately 94% used (12 GiB free), 11 GiB RAM with swap already consumed, six CPUs under load. | Separate disposable runner/VM preferred; no SDK/container downloads to shared VPS without explicit capacity and risk approval. |
| ENV-03 | Disposable Postgres16/Redis test resources are not provisioned for this candidate; rich reset is destructive and non-transactional at whole-generator level. | Fresh isolated DB/volumes/keys, no published host ports, reviewed exact target and recovery; then persisted UAT checks. |
| GIT-01 | Observer's Forgejo SSH publication was previously denied; local origin fetch tracks main only, not live `desarrollo`; actual protected checks/runners unverified. | Authorized publishing identity, live base/ref validation, exact-SHA PR/check evidence; no credential workaround. |
| UAT-01 | R7 needs per-case evidence, product/clinical/security sign-offs, exact release candidate and dependencies. | Actual case execution with inspectable assets; human approvals. A contract-only artifact is not launch acceptance. |

## Safe next sequence

1. Keep current isolated candidate and all existing release environments unchanged.
2. Confirm exact authorized Forgejo target `desarrollo`, access identity and required check contexts before any push/PR.
3. Provision or designate a separately authorized disposable runner; run supported Node/Flutter tests on the exact candidate.
4. Create distinct TDD fix branches for SEC-01/02/03/04/05/06/07, FIN-01, TRN-01, ADM-01/02; review severity and live impact before promotion.
5. Validate catalog reset and counts only in an explicitly verified empty/disposable PostgreSQL environment.
6. Reconcile R7 and MED-T04 evidence case by case. No clinical/release PASS without actual run artifacts and sign-off.

**Never include `.env` files or live credentials in reports or deliverables.** Any new configuration variables must be listed for manual configuration. No live data, containers, origin, `main`, V3 or V4 deployment were changed as part of this ledger preparation.
