# CarePoint V4 — Twenty-sixth wave source gate

Date: 2026-11-09. **Selected source gate: PASS. Authenticated/visual UAT: NOT_RUN. Release readiness: NOT_ESTABLISHED.**

## Environment and change identity

- Isolated linked candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`.
- Baseline `058297f` (R25 source report). R26 Admin implementation commit: **`a86daa1`**, `fix(admin): discard outdated governance queue reloads`.
- No V3 modification, live service operation, real user/session, secret or `.env` access, database mutation, dependency installation, application deployment, push or merge. All remote operations used the specified VPS SSH Gateway.
- Three pre-existing user-modified files were neither opened nor staged as part of R26: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.

## Implemented: Admin credential-review queue GET ordering

The R25 success-only terminal `approve` / `reject` local dismissal could be undone if an older GET settled after the action-triggered reconciliation request. R26 adds a private monotonically increasing `useRef` request generation to `apps/admin/components/ProviderGovernanceQueue.tsx`:

1. Every `load()` claims a new generation.
2. A superseded request cannot handle 401 redirects, parsed payload, row/page updates, errors, or loading-state completion. The code checks ownership after both awaited `fetch()` and `json()` boundaries and in `catch`/`finally`.
3. The existing kind/category-family effect invalidates outstanding GETs on cleanup; the following effect may start a valid new load.
4. Backend authority, actionable-state filter, review actions, pagination contract, localized messages and R25 terminal-success semantics remain unchanged.

The new dependency-free `apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs` executes source-extracted `load`, `act` and effect bodies using deferred synthetic fetch/JSON responses and controlled settlement orders. It tests successful approve/reject followed by older GET, reconciliation failure, stale/current 401 and errors, spinner ownership, JSON parsing delay, scope cleanup, current filtering and nonterminal/failed POST actions. It is not a React render test or backend acceptance.

### Test-first and independent review evidence

- **RED before code change:** new race script against base `058297f` had 1 pass and 6 expected behavior failures (stale row resurrection, obsolete redirect/JSON/error settlement and no cleanup). No parse error was the observed reason.
- **GREEN after minimal code change:** new race script plus four existing Admin source scripts: **28/28 PASS**, exit 0. Root independently reran this set on the candidate with identical passing count.
- **Independent preflight:** approved latest-started request sequencing with explicit lifecycle limitations. **Independent task review:** spec compliance PASS; code quality PASS, no Critical or Important findings; Minor gaps in negative-test granularity (rejected JSON/stale non-OK and working-state overlap not all individually asserted).
- **Root combined selected verification:** eight distinct source-only Node18 scripts, **42 tests, 42 PASS, zero failures**, exit 0. Exact command below. Staged diff whitespace check passed for only the four owned implementation/plan/spec files before commit.

```sh
node --test \
  apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs \
  apps/admin/scripts/v2-b6-governance-smoke.mjs \
  apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs \
  services/api/scripts/otp-registration-delivery-contract-smoke.mjs
```

These checks do not establish Node22+ project compilation, mounted Next/Flutter behavior, clinical security acceptance, UI design parity, backend persistence, production readiness or user UAT. Node on candidate was `v18.19.1` while application engines require `>=22.11.0 <25`; Flutter/Dart were unavailable. No unsupported package/build process was run.

## Parallel audit dispositions

| Area | R26 evidence | Status / remaining gate |
| --- | --- | --- |
| Admin GET race | Source trace, RED/GREEN synthetic deferred-response harness, independent review and candidate commit `a86daa1`. | **IMPLEMENTED / selected SOURCE PASS;** browser/authenticated UAT **NOT_RUN**. |
| Patient Home medication card | Source currently reads empty enabled-reminder list as “no reminders” while initial atomic dashboard data is pending or failed. Existing `_appointmentSnapshotReady` can distinguish truly loaded/empty from unavailable. Two related Patient Node scripts **8/8 PASS** but do not cover this missing distinction. | **DEFECT CONFIRMED IN SOURCE; PROPOSAL ONLY.** Localized EN/ES/FR/AR readiness-first UI spec prepared. No Dart/Flutter code changed, widget/visual UAT **NOT_RUN**. |
| Provider login visual parity | Three distinct surfaces: Admin Next split-brand login, Provider Flutter direct centered login (also web-target scaffold), Clinical Next shared Doctor/Other Provider centered login. Direct Provider login and logout wiring already exist. | **SOURCE_INSPECTED.** Target surface/screenshot acceptance needed before parity design; no source change or runtime verification. |
| Credential archive on reject | Normal registration and submission establish matching provider; reject transaction contains a real `if (provider)` branch that skips archive when provider is absent but still terminally rejects onboarding. Schema does not enforce onboarding-to-provider FK. No reachable normal-flow orphan/actual evidence loss demonstrated. | **DEFENSIVE CONSISTENCY GAP / DESIGN ONLY.** A fail-closed provider/class-match check with isolated transactional tests is proposed; no database actions or UAT. |
| Registration OTP negative widget tests | Prior R25 source guard is `deliveryMode == 'display'` with non-null `testOtp`; current R26 root re-ran API policy script in the combined command (6/6 selected tests). Development/test API-only disclosure remains distinct from authenticator MFA. | **SOURCE POLICY PASS; FLUTTER UAT NOT_RUN.** One R26 broad remote source search was explicitly rejected by Gateway; agent did not retry or bypass it and used prior evidence for a design-only test matrix. No email transport verification. |

## Explicitly unsolved and blocked

1. **Newest response contains stale backend data:** request generations discard outdated requests, not stale content in the currently newest successful GET. Server read-after-write / optimistic-version semantics need separate evidence before adding client tombstones.
2. **Old POST after scope change/unmount:** cleanup invalidates already-pending GETs, but a previously started POST callback can later initiate a fresh stale-closure `load()`. This is outside the narrow guard and needs a lifecycle/active-scope contract if the UI supports such switching.
3. **Additional negative tests:** rejected `json()` promise, superseded non-OK and precise working-state overlaps would strengthen the source harness; task review labeled these Minor, not proven runtime failures.
4. **Patient medication UX:** proposed readiness-first loading/unavailable distinction is not yet approved or implemented; needs separate TDD scope and Flutter-enabled follow-up.
5. **Provider visual target:** choose existing Flutter Provider (including web target) vs shared Clinical Web; latter also changes Doctor login. Do not modify authorization flows to mimic Admin appearance.
6. **OTP:** the Gateway-denied broad inspection was not retried. Future exact widget inspection must follow explicit permitted paths. Registration SMS/display is not evidence of email OTP delivery; never expose authenticator MFA codes.
7. **Runtime acceptance:** Node22+ isolated app test/build prerequisites, Flutter analyze/widget/device, authorized synthetic Admin archive/queue HTTP/browser evidence and role/security UAT remain **NOT_RUN/BLOCKED**. This report does not promote `PRIMARY_READY` or any release gate.

## Next suggested order

1. Preserve the R26 candidate source fix and protected user changes. Seek isolated compatible app and Flutter tooling before claiming runtime acceptance.
2. Add the separately scoped Patient medication empty/loading/unavailable source test and UI improvement once its localized design is accepted; retain Schedule unchanged.
3. Define a Provider login parity reference/target surface, then implement presentation-only changes with authentication/MFA regression protection.
4. Add a mocked backend reject-provider integrity check; only then consider a transaction-local fail-closed correction if needed. No production data regeneration without a verified isolated target.
5. Execute Admin governance, Patient, Provider and OTP UAT on disposable synthetic fixtures; record actual PASS/FAIL in the protected ledger through its approved workflow, not through this source report.
