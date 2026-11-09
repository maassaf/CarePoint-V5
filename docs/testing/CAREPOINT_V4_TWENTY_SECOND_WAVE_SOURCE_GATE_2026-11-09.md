# CarePoint V4 — Twenty-Second Wave Source Gate

**Date:** 2026-11-09
**Scope:** bounded source review, implementation design, and isolated test planning.
**Status:** **REVIEW / DESIGN COMPLETE FOR FIVE TRACKS; NO PRODUCT IMPLEMENTATION IN THIS WAVE YET.**

## Target and safety boundary

The inspected integration candidate is the existing linked worktree at
`/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`,
branch `candidate/v4-ci-admin-otp-catalog-20261107`, observed baseline
`4e4cd8b`. A read-only controller verification on 2026-11-09 confirmed the
worktree path, branch, SHA, and Node `v18.19.1`.

Three pre-existing, user-owned modified files were identified from `git status
--short` and deliberately left untouched:

- `.ci/v4-adm02-unit-status-contract.test.mjs`
- `.ci/v4-negative-regression-matrix-contract.test.mjs`
- `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

The only gateway used for VPS source inspection was **VPS SSH Gateway**. No
deployment, push, merge, database read/write, authenticated UI, external live
HTTP, service restart, environment file, credential, Docker command, or V3
operation was part of the round-22 investigative work. The account/profile
implementation targets were not edited. Flutter/Dart runtime tooling is absent
from the inspected environment.

## Evidence and disposition

| Track | What the source examination or plan established | Disposition / unresolved proof |
| --- | --- | --- |
| Patient Profile questionnaire discovery | The existing `accountTab()` action group has an edit-profile action followed by emergency contacts. The questionnaire route already exists as `openRequestedQuestionnaires()`, passing session and locale with `Directionality`; the clinical area already exposes `PatientQuestionnaireStatusCard` and the requested-questionnaires entry. A two-file plan adds a Profile action reusing that callback and localized label, and a test-first bounded source assertion. | **Provisional design independently reviewed PASS; implementation NOT_STARTED.** “After Personal Information” could mean following the Profile edit action or appearing inside its form. The provisional first option guarantees logical child order, not a separate physical row in responsive `Wrap`. The reviewer recommends confirming placement before changing behavior. |
| Patient questionnaire versioning / history | Source shows append-only encrypted submissions with original template-version ID, sequence and previous-response link. The inspected service has newest response and latest-two comparison paths, while the inspected patient page/client does not demonstrate an arbitrary historic-response browser. | **Storage-path source evidence only.** A fully browsable read-only history is **NOT_VERIFIED**. Next design task is a paginated patient-scoped list and response-by-ID read with cross-patient denial tests. Do not call the existing requested-questionnaire page a history UI. |
| Admin Credential Review Queue | The earlier `e1ca205` frontend filter and source-traced backend list restrict actionable review states; frontend filter is defensive. Round 22 defined ten synthetic authenticated UAT cases for state transitions, fresh API reads, refresh, tabs, permissions, document isolation, and no transient disclosure. | **3 existing source/model scripts, 13/13 Node tests PASS. UAT design ready; all ten authenticated cases NOT_RUN.** The historical symptom of approved/rejected items remaining in the queue is not closed without action response, persisted state, normal GET, UI and build provenance evidence. |
| Credential archival and reviewer download | Source traces show both approval and rejection invoking the archival helper when a provider exists; all source document rows are iterated and encrypted-object metadata/references are preserved. Admin detail lists credential documents/history, and the reviewer download route scopes provider, credential and document with a permission declaration. Rejection without a provider skips archival. | **Bounded source trace, not authenticated UAT.** Independent source inspection confirmed no explicit post-decryption byte-length/SHA-256 comparison before successful download response. Eight integrity/relationship/permission test scenarios (INT-01–08) are designed but **NOT_RUN**. Neither corruption nor authorization exploit was demonstrated. |
| Shared MFA input source-smoke maintainability | An eight-test source-smoke from round 20 has a possible whitespace/format-only false failure. A narrowly bounded parser/formatting-resilience plan was drafted with fail-closed extraction and mandatory semantic mutants. | **Design only; no new test execution claimed.** This is not a demonstrated MFA security fault. Defer the cosmetic hardening if semantic mutant rejection cannot be proven at least as strict as the existing smoke. |

## Observed test evidence and limits

- At the initial round-22 candidate baseline, the existing
  `node services/api/scripts/v2-patient-questionnaire-status-ui-smoke.mjs`
  completed successfully (`PAT-107 questionnaire staleness reminder acceptance
  passed`). This test predates the proposed Profile entry and does **not**
  assert its location or prove interactive Flutter navigation.
- A second, independent read-only regression pass on `4e4cd8b` executed four
  source-only Node scripts with `timeout 20s` each: PAT-107 questionnaire
  status, ADM-077 questionnaire monitoring, ADM-076 trigger rules and DOC-084
  doctor-requested questionnaires. **4/4 scripts exited 0**. ADM-076 also
  imports ADM-077; the repeated success output is not a fifth independent
  script. The compiled-output questionnaire engine smoke was deliberately
  skipped, and all protected dirty paths remained unchanged.
- Three independent Admin review-queue source/model scripts executed with
  `node --test`: `v4-provider-governance-actionable-queue-smoke.mjs` (5/5),
  `v4-provider-governance-request-changes-review-smoke.mjs` (5/5), and
  `v4-provider-governance-pagination-smoke.mjs` (3/3). All **13/13 TAP tests
  passed, 0 failed** on the unchanged baseline. Their synthetic model and
  source assertions do not verify a live Admin-to-backend transition.
- Previous round-21 source-gate tests and independent reviews are historical
  evidence, **not rerun as part of this report**. No new 52/52 live UAT, CI,
  compilation, runtime, document-download or archival-flow PASS is asserted.
- An isolated authenticated V4 test environment, synthetic fixtures and an
  approved Flutter-capable execution context remain necessary for visual,
  role/accessibility, persistence and integrity acceptance.

## Prioritized next work

1. **Unblock Patient placement.** Confirm whether the requested questionnaire
   access belongs **in the Profile tab immediately after Edit Profile**
   (recommended minimal route reuse) or **inside the Personal Information
   editing form** (requires unsaved-edit navigation design). Once confirmed,
   execute the reviewed test-first two-file plan, demonstrate RED then GREEN,
   and independently review the limited diff. Do not claim Flutter runtime
   acceptance from the Node source smoke.
2. **Run the Admin queue checklist** only on an owner-approved isolated V4
   synthetic deployment. Capture exact build provenance, authorization role,
   action mutation, independent persisted-state read, later normal GET and
   rendered item ID. Keep cases `NOT_RUN` until evidence exists.
3. **Specify questionnaire history acceptance** independently of Profile
   navigation: all three synthetic revisions retained across two template
   versions, patient-only read, immutable historical responses, pagination,
   and cross-patient denials.
4. **Review the document metadata-integrity proposal** with security ownership
   and fail-closed unit cases before implementation. Preserve existing AES-GCM
   envelope checks, relationship scoping and reviewer permission checks.
5. **Defer MFA source-smoke formatting improvements** unless a no-write test
   harness demonstrates formatting-only GREEN and all required semantic
   mutants RED without reducing coverage.

## Gate conclusion

**No release gate is promoted by this wave.** The source-level archive trace
and questionnaire revision inventory refine the remaining work; the Admin
queue checklist makes historical acceptance executable. Patient UI placement,
authenticated UAT, runtime Flutter validation and the optional integrity
check remain open. Work may continue in independent, bounded tasks without
altering V3 or user-owned dirty files.
