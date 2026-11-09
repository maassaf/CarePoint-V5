# CarePoint V4 — R29 Authenticated UAT Preparation

**Date:** 2026-11-09

**Document status:** preparation only; authenticated runtime UAT **BLOCKED / NOT_RUN**.

**Release decision:** not established; this document does not establish `PRIMARY_READY`.

## 1. Purpose and evidence boundary

Prepare a reproducible, bounded authenticated Admin and Patient runtime verification of the R28 Admin POST-lifecycle correction and the R27 Patient medication-state correction. No tests, sign-ins, services, network requests, fixture writes, or deployments were performed to produce this document.

Sources reviewed locally:

- `sdd/r29-uat-readiness-review.md`
- `docs/testing/CAREPOINT_V4_TWENTY_EIGHTH_WAVE_SOURCE_GATE_2026-11-09.md`
- `docs/testing/CAREPOINT_V4_TWENTY_SEVENTH_WAVE_SOURCE_GATE_2026-11-09.md`

R27 reports Patient correction `bcd0415` and 58 passing source checks. R28 reports Admin correction `022fe1b` and 70 passing source checks, including 40 Admin checks and 12 newly added lifecycle cases. These are reported source-contract results, not independently rerun results, Flutter execution, mounted React tests, or live UAT. Before execution, record the actual candidate revision and demonstrate inclusion of both corrections; the reports do not prove the current HEAD or any deployed revision.

## 2. Authorization and prerequisites

All items below are execution gates. Missing authorization, fixtures, tooling, or deterministic observation makes the affected cases **BLOCKED**, not PASS.

| Prerequisite | Required evidence before execution |
| --- | --- |
| Isolated runtime and authority | Explicit approval to launch the disposable isolated V4 runtime, authenticate, intercept test traffic, and write/reset synthetic fixtures. Record the approved environment identifier and base URL only after supplied and verified; none is supplied by this plan. Do not target V3 or an existing deployment. |
| Revision pin | Exact commit SHA, branch/worktree identity, and evidence both correction commits are included. Record the revision actually served by each tested app/API. |
| Admin/API toolchain | Node **22**, the package-manager version and lockfile selected from approved manifests, dependency-resolution result, and the repository-declared typecheck/build/test commands and outcomes. Node 18 source-script success is insufficient. Do not invent command names or install tools without authorization. |
| Patient toolchain | Compatible Flutter SDK/Dart versions selected from approved project constraints; supported platform/device or emulator; dependency-resolution, analyzer, target build, and relevant widget/integration-test results. Merely finding executables does not satisfy this gate. |
| Synthetic identities | Approved disposable Admin and Patient accounts with stable roles and ordinary approved sign-in. Obtain identifiers through the authorized workflow; do not invent credentials, accounts, tokens, or URLs. |
| Fixtures and reset | Isolated non-sensitive records with known initial states, test-run ownership, and an approved repeatable reset/cleanup procedure. No real patient/provider information or real OTP delivery. Changes must be confined to disposable fixtures. |
| Browser harness | Record runner/browser versions. Support holding application-originated POST/GET responses before delivery, controlling status/body settlement, and correlating request start/release timestamps without retaining authorization headers. |
| React lifecycle observation | A reliable test-only observation that the relevant effect cleanup has executed, without changing production behavior. Route clicks, URL changes, screenshots, and arbitrary sleeps alone do not prove cleanup. |
| Patient state controls | Independently controllable valid reminder, appointment, and catalog responses, locale switching, refresh/retry control, and accessibility tooling. Aggregate readiness depends on the shared appointment/reminder/catalog state; delaying reminders alone may not exercise the intended transition. |

Do not read `.env`, secret files, or unrelated paths. Do not expose passwords, cookies, tokens, authorization headers, or real health data in screenshots, logs, traces, or this document. Do not open or modify the protected existing dirty paths: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.

## 3. Non-destructive fixture protocol

1. Allocate a unique synthetic run identifier and record only non-sensitive fixture IDs in evidence. Use disposable queue records and a synthetic Patient reminder dataset; never repurpose existing live records.
2. Reset each case/subcase independently to its documented initial state. Select an ordinary supported queue action on a disposable record; if it changes state, verify the isolated fixture can be reset safely. Do not bypass disabled buttons or the working lock.
3. Install response holds before clicking an action. Preserve the application's real fetch/POST initiation. Identify each delivered response as controlled synthetic delivery or an isolated API response; an intercepted success does not prove backend persistence or transaction correctness.
4. Record initial data, baseline GET count, action POST count, action-owned GET count, route, request IDs, relevant timestamps, and visible state. Record fixture-only changes and approved cleanup/reset outcome after the case.
5. Stop if isolation, role, target, reset ownership, or data sensitivity is uncertain. Never broaden the target or use real data to unblock a case.

## 4. Admin: six authenticated old-POST lifecycle case families

Use the actual fixed-scope production queue route/component and a safe destination that unmounts it. Resolve both from the approved runtime; no route URL is invented here. Do not manufacture a retained-instance scope-switch journey. Each listed variant is a separate evidence row and reset fixture.

| ID | Controlled browser sequence | Expected observations |
| --- | --- | --- |
| A1 — stale POST 401 | Sign in; establish baseline; hold action POST; navigate away; deterministically observe effect cleanup; release controlled 401. | No obsolete login redirect, no action-reconciliation GET started after cleanup/release, and destination remains usable. |
| A2 — stale POST success | Repeat A1 with a valid successful response/body. | No new action-owned GET, success/error publication, or obsolete working-state publication after cleanup. Do not infer that the server action was cancelled. |
| A3 — stale body settlement | While mounted, deliver POST headers but defer JSON body completion; unmount; observe cleanup; then settle body. Run valid-JSON and rejected-body variants separately. | No obsolete continuation, redirect, reconciliation GET, or state publication. If deterministic deferred body parsing is unavailable, mark the affected variant BLOCKED. |
| A4 — reconciliation GET already started | Complete a current POST successfully; hold its action-owned reconciliation GET; unmount; observe cleanup; release GET. Run 401 and valid-success variants separately. | No stale redirect or publication. Evidence must show this GET started **before** cleanup; it is not a forbidden new post-cleanup GET. |
| A5 — current 401 controls | Remain mounted with unchanged owner. Deliver current POST 401 in one run and current GET 401 in a separate run. | Established login redirect occurs in both controls. Suppressing a valid current redirect is FAIL, not a successful stale-response fix. |
| A6 — current success and manual refresh | Stay mounted; complete valid POST and reconciliation GET. Separately exercise ordinary same-scope manual refresh with a reset fixture. | Established success-only terminal-row behavior, current data refresh, note handling, and working lock remain usable. Manual refresh is not incorrectly fenced by an old action owner. |

For A1–A4, state-publication assertions require deterministic mounted React/test instrumentation or equivalent observations, not just an absence of console warnings. If unavailable, mark the relevant assertion BLOCKED. Record the ordering of cleanup and response/body release explicitly. Behavior during navigation **before passive cleanup** is a separate characterization, not a guarantee of the correction. Retained-instance `working` reset policy remains outside scope.

## 5. Patient: four-locale medication runtime matrix

Run every case below separately in **EN, ES, FR, and AR** after the Flutter prerequisite gates. Use fresh controlled state for initial-load cases. Record the actual app/platform, supported narrow viewport, text scale, locale, fixture contents, and response ordering.

| ID | State or transition | Expected observations in each locale |
| --- | --- | --- |
| P1 — initial unready loading | Hold the relevant aggregate initial load before readiness. | Localized loading copy, not empty or unavailable copy; Manage medication reminders remains actionable. |
| P2 — initial unready failure | End the relevant load with a controlled failure before readiness. | Localized unavailable copy, not a false empty state; Manage remains actionable. |
| P3 — ready empty | Complete accepted successful responses with an empty reminder set. | Established localized ready-empty state; Manage remains actionable. |
| P4 — ready populated | Supply valid mixed enabled/disabled reminders, including more than three enabled times. | Only enabled reminders count; established count and first-three-times behavior is preserved; Manage remains actionable. |
| P5 — refresh, failure, recovery | From a known state, delay a subsequent refresh, fail it, then retry successfully. | Capture actual loading/readiness/refresh transitions. No misleading ready-empty presentation while unready; recovery produces the expected accepted state. Do not assume an undocumented refresh UX or require the card to become unready if it retains a ready snapshot. |
| P6 — Manage navigation | From each P1–P5 observable state, open the actual medication-reminder destination and return safely. | Navigation remains available and arrives at the correct existing destination without changing real patient data. Use an independent reset/run if navigation would disrupt another transition. |
| P7 — layout and accessibility | Inspect each state and transition at the recorded narrow supported viewport/text scale with platform accessibility tools. | No raw localization keys, overflow, or unintended truncation; readable copy/times and sensible semantics/focus. AR has actual RTL direction and sensible alignment, not merely Arabic strings in an LTR layout. |

Capture one sanitized screenshot per state/locale plus targeted transition traces and accessibility observations. Node source-contract state tables do not execute Dart or establish translations/layout at runtime. Malformed successful-payload schema tolerance is a deferred separate issue, not a promised R27 guarantee.

## 6. Evidence record and outcome rules

Create one evidence row for each executed case/subcase/locale, not a single result for the planned suite. For Admin, locale may be recorded as the actual chosen locale; it must not be silently assumed. Store evidence only in an approved location and use links only after files exist and are reviewed for secrets/PII.

| Field | Required content |
| --- | --- |
| Case identity | Case/subcase ID, run ID, timestamp with timezone, operator/reviewer identifier as approved. |
| Runtime | Exact served revision, isolated environment identifier, actual route, browser/runner or Flutter/Dart/platform versions, viewport/text scale and locale. |
| Fixture | Non-sensitive fixture IDs, initial state, enabled/disabled reminders/times where applicable, reset procedure/outcome. |
| Exact steps | Reproducible actions, response source/status/body variant, held request IDs, counts, and cleanup/request/body-release ordering. |
| Expected | Every applicable assertion from the case, written before comparison. |
| Observed | Actual visible behavior and instrumented/network observations; do not replace with expected text. |
| Evidence | Sanitized screenshot, trace, request-count and cleanup-observation references; build/analyzer/test output as applicable. |
| Status | Exactly **PASS**, **FAIL**, or **BLOCKED**. |
| Detail | Assertion failures, missing prerequisites, incomplete observations, and follow-up owner/action; include `NOT_RUN` when no execution occurred. |

**PASS** requires every required assertion to be observed with reproducible evidence. **FAIL** means an executed assertion was contradicted; preserve the failing observation even if other assertions are blocked. **BLOCKED** means execution or a required observation could not be completed safely or deterministically; distinguish `NOT_RUN` from `INCOMPLETE` and state the blocker. Do not reclassify an observed product failure as an infrastructure-only blocker. A plausible screenshot or passing source script alone cannot establish PASS.

## 7. Execution order and exit boundary

1. Obtain authority and verify isolated target, revision, synthetic identities, fixture/reset ownership, and sanitized evidence storage.
2. Verify Node 22 Admin/API dependency, typecheck/build/test gates and Flutter dependency/analyzer/build/widget/integration gates using approved project commands. Record failures/blockers before browser execution.
3. Execute Admin A1–A6 variants with current-401 controls and deterministic cleanup evidence.
4. Execute Patient P1–P7 in all four locales, including refresh/recovery, actual Manage navigation, AR RTL, and accessibility.
5. Review evidence, verify fixture cleanup/reset, and report PASS/FAIL/BLOCKED per case with remaining blockers. Do not claim complete authenticated UAT when any required variant lacks evidence.

The bounded matrix above is **separate from the 52-case live UAT program**. Neither 58/58 nor 70/70 source checks, nor a future pass of this preparation matrix, is a 52/52 live revalidation. A 52/52 claim requires the approved live case definitions, authorized runtime/revision, execution and reviewed evidence for every case, and authorized updates to its distinct ledger. This document does not open or update that ledger.

Backend rejection/archive fail-closed behavior and real transaction rollback are a separate workstream; intercepted browser responses do not establish them. This plan grants no authority for deployment, release approval, pushing, merging, CI cutover, database changes outside approved disposable fixtures, or changes to V3/existing deployments.

## 8. Status at preparation time

| Gate | Status |
| --- | --- |
| Local preparation based on the three cited reports | Documented; no runtime certification |
| Node 22 Admin/API build/typecheck/runtime prerequisites | BLOCKED — NOT_RUN in this preparation |
| Compatible Flutter analyzer/build/widget/integration gates | BLOCKED — NOT_RUN in this preparation |
| Admin A1–A6 authenticated browser execution | BLOCKED — NOT_RUN |
| Patient P1–P7 four-locale/RTL/accessibility execution | BLOCKED — NOT_RUN |
| Separate 52/52 live UAT and `PRIMARY_READY` | NOT_ESTABLISHED |
