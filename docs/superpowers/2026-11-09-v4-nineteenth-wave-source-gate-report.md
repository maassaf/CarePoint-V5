# CarePoint V4 — Round 19 reviewed source-gate report

Date: 2026-11-09 UTC

**Disposition: REVIEWED SOURCE-GATE ONLY — RELEASE NO-GO.** The bounded round 19 Admin IAM test-hardening change has independent review approval and fresh Node 18 source-suite evidence. Supported Node 22, Flutter, database-backed behavior, authenticated/live UAT, clinical acceptance, and release promotion are not validated by this report.

## 1. Candidate identity and evidence provenance

- Branch: `candidate/v4-ci-admin-otp-catalog-20261107`.
- Prior round 18 HEAD: `1550e62`.
- Round 19 HEAD verified by root: `2f79089` — `test(admin): pin sanitized IAM outage response body`.
- Root-verified change inventory: one file, `apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs`; **5 insertions, 2 deletions**. No production runtime source change is claimed.
- Root reports the three original unrelated dirty files remain and no paths are staged. Their contents are not included in the reviewed commit inventory; this is not a clean-worktree claim.
- Prior round 18 **52/52 Node 18 source tests PASS** remains historical evidence only. There was **no fresh overall 52/52 rerun** established for round 19 and no 52/52 live-UAT result.

This self-contained report records results supplied by root after independent verification, and controlled mutation results supplied from the implementer. The report author did not independently access the VPS/remote Git or execute these project commands. Distinguish root-verified execution, implementer-controlled mutation evidence, historical source reconnaissance, and NOT_RUN gates below. The command paths are candidate-relative.

## 2. Fresh root-verified Node 18 source checks

Root supplied the following fresh results for the round 19 candidate at HEAD `2f79089`. **Every command below exited 0.** These are source/offline checks, not live runtime or clinical acceptance tests.

| Exact command | Observed result | Scope limitation |
| --- | --- | --- |
| `node --test apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs` | **16/16 PASS** | Admin IAM source/VM harness; not live session/cookie/browser UAT |
| `node --test apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` | **8/8 PASS** | B6 audit-export source suite; not authenticated live export acceptance |
| `node services/api/scripts/v4-patient-dependents-submission-smoke.mjs` | **PASS — 49 source contracts** | Source submission/authority contracts; not persisted relationship or clinical UAT |
| `node services/api/scripts/v2-patient-dependents-ui-smoke.mjs` | **PAT-133 / PAT-134 / PAT-135 passed** | Source smoke only; these identifiers do not denote executed live UAT here |
| `node --test services/api/scripts/otp-registration-delivery-contract-smoke.mjs` | **6/6 PASS** | Registration OTP delivery/display source contract; not actual SMS/mobile delivery |
| `node services/api/scripts/v2-transport-phase5-smoke.mjs` | **Contract acceptance PASS** | Transport phase 5 source contract; not live transport acceptance |
| `node services/api/scripts/v2-transport-phase6-smoke.mjs` | **Contract acceptance PASS** | Transport phase 6 source contract; not live transport acceptance |

Keep these separately named evidence sets. Do not sum them into a new overall unique-case count or substitute them for the historical 52/52 gate.

## 3. Admin IAM changelog and review

| Item | Reviewed round 19 result |
| --- | --- |
| Exact sanitized response body | Test assertions pin the expected parsed outage JSON body, covering the generic message and rejection of extra properties rather than only broad text matching. |
| Test-only status-expression cleanup | Redundant expected-status expression simplified within the bounded test change. No production behavior change is asserted. |
| Independent specification review | **Passed** according to root's verified reviewer result. |
| Independent quality review | **Approved — no issues** according to root's verified reviewer result. |
| Commit and inventory | `2f79089`, one test file, 5 insertions / 2 deletions. |
| Fresh root verification | IAM 16/16 and audit-export 8/8 PASS on Node 18, both exit 0. |

### Controlled in-memory mutation evidence

The implementer reported an initial unmutated **16/16 PASS** control. Each separate controlled in-memory mutant produced **6 intended `deepStrictEqual` RED failures and 10 green tests**:

1. Mutant A changed the generic outage message to an incorrect value.
2. Mutant B added the unexpected property `extra: true`.

These controlled failures demonstrate sensitivity to those two response-contract regressions in the source harness. They are intentional test mutations, not candidate defects or live failures. No persisted production-source edit or live-runtime mutation occurred; the mutants changed only disposable in-memory source evaluations. The separate fresh root run at committed HEAD restored/confirmed the unmutated 16/16 green source result.

## 4. Investigation conclusions and limits

| Workstream | Evidence-backed statement | What remains unproven / next action |
| --- | --- | --- |
| Patient dependents | Fresh source checks passed 49 contracts plus PAT-133/134/135. Existing-patient relationship access requires approval and legal authority. | Runtime authorization, persisted approval, revoked authority and clinical context behavior require authorized isolated/live acceptance evidence. |
| Provider historical composer exception | Prior tracked-source investigation did not find `resolvedPatientId`; the current Flutter composer locator is `packages/mobile_core/lib/clinical_orders.dart`. | Absence does not prove the historical issue fixed. Obtain deployed SHA, original stack, affected Web/app source revision and reproduction before a proposed correction. No Provider fix claimed. |
| Registration OTP | Shared implementation is used in four mobile apps. Display requires `NODE_ENV` dev/test **and** delivery mode `display`. Registration is **PHONE/SMS**, not verified-email registration. Fresh source suite passed 6/6. | Actual SMS delivery, HTTP/mobile behavior and production non-disclosure require dedicated acceptance evidence. |
| Login MFA | Login MFA uses **TOTP**, distinct from registration PHONE/SMS OTP. | Registration evidence must not be reused as login-MFA acceptance; shared MFA input validation remains deferred. |
| Admin catalog CRUD | Prior source investigation found CRUD for specialty, category, unit and observation catalogs. | Source presence is not complete authorization, persisted-data or UI acceptance. No catalog redesign or new catalog implementation is attributed to round 19. |
| Conversion pagination at 101+ | Prior reconnaissance reproduced truncation in a **source projection**, associated with `slice(0,100)` before pagination in `apps/admin/components/ClinicalMetricsManager.tsx`. Independent source read was permission denied. | **BLOCKED / UNCONFIRMED product defect.** No independently verified product bug, exact-deployed-build reproduction or implemented fix is claimed. Require authorized read and controlled 101+ fixture; do not bypass the denied access. |

## 5. Gate ledger

| Gate | State | Evidence / follow-up |
| --- | --- | --- |
| G19-01 candidate identity | Root verified | Branch and HEAD `2f79089` identified; prior anchor `1550e62` retained. |
| G19-02 bounded IAM test hardening | Reviewed | One-file test-only commit; independent spec pass and quality Approved, no issues. |
| G19-03 focused source verification | PASS — source only | Fresh Node 18 IAM 16/16, audit-export 8/8, and separately listed dependent/OTP/transport checks, all exit 0. |
| G19-04 mutation sensitivity | Implementer evidence | Two controlled in-memory mutants each yielded six intended RED assertions; root's committed-head source suite is green. |
| G19-05 full historical 52-test gate rerun | NOT_RUN this round | Keep prior 52/52 labeled historical; no fresh overall count inferred. |
| G19-06 supported Node 22 / Flutter | NOT_RUN | Authorized compatible runners, exact SHA/build, commands and inspectable output needed. |
| G19-07 database-backed / live UAT | NOT_RUN | Approved isolated fixtures, case-level expected/actual evidence, tester/time/build, and clinical/security sign-off needed. |
| G19-08 pagination diagnosis | BLOCKED | Authorized independent read and exact-build 101+ fixture before diagnosing or fixing product behavior. |
| G19-09 historical Provider diagnosis | BLOCKED | Deployed SHA, original stack/source and minimal reproduction needed. |
| G19-10 release promotion | **NO-GO** | Source-only results do not close supported-runtime, mobile, data, policy or acceptance gates. |

## 6. Deferred policy and blocker register

Clinical delegated-order read/write policy remains deferred. Prior review identified delegated lab writes followed by an order read that can return 403. This is not live proof that the preceding write succeeded or failed. Clinical/authorization owners must choose a target-read-basis preflight or authorized minimal receipt contract, then verify persisted state, read permissions and disclosure in controlled tests.

Also deferred: shared four-app MFA submit guard; Patient Transport saved-location provenance; and downstream-503 session behavior in `verifyIssuedAdminSession`. Source checks do not resolve supported-runtime, Flutter, isolated-data, permission, clinical/security or release-sign-off blockers. Historical findings need final-build triage before being labeled current or resolved.

## 7. Execution boundaries and handoff

No data regeneration, push, merge or deployment was performed as part of this round's reported work. The bounded candidate commit above is the only new source change inventoried here; no pagination fix, Provider fix, registration rewrite or catalog redesign is claimed. V3 remains outside scope.

The report compiler performed no additional VPS operation, test execution, or application-source mutation; all execution evidence is attributed above to the root controller and implementer.

**Final disposition: reviewed bounded source-gate evidence accepted as described; release remains NO-GO.** Continue with separately authorized supported-runtime and Flutter checks, isolated database/live UAT, unresolved policy decisions and clinical/security release approval. Do not label the platform production-ready from these results.
