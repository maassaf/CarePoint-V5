# CarePoint V4 Patient Home — Chart Error Isolation

## Context and intent

An accepted chart history request currently writes failures to the page-wide `error` field. The dashboard refresh owns that same field and clears it, but later successful chart queries do not. A chart-only failure can therefore persist across metric changes and be mistaken for a whole-dashboard failure, while the failed chart also displays `noMeasurements`. This is a UI correctness issue; no medical records or write payloads are implicated.

## Approaches and chosen policy

1. **Selected: independent chart error state.** Retain `error` for full-dashboard `_load` only, add `String? chartError` for history. Clear chartError on dashboard refresh and when a current history request is accepted; set chartError only on history failure while the existing four-part ownership predicate holds. Render a chart-local failure block after the loading branch, before `noMeasurements`, with a refresh icon that retries the current metric via `_loadMeasurements`, not full `_load`. Its error text and icon follow the existing dashboard error style. Preserve mounted/error ownership and metric selection revisions.
2. Clear global `error` on chart query start/success. Rejected because this could erase an unrelated real full-dashboard load failure.
3. Keep one error field but attach source tags/epochs. Rejected as larger and riskier than two separately owned states.

## Scope and behavior

- Only Patient Home presentation/state and its clean source-only ownership regression guard plus one new focused source/model smoke may change. Do not change shared API, observation writes, chart data/stats, visit navigation, medication widgets, metric-selection generation, or fallback `noMeasurements` on genuine empty success.
- `_load` clears both dashboard error and chart error; `_loadMeasurements` clears only chart error when it legitimately claims the current metric query. Dashboard error survives chart retries and successes; chart error cannot paint after a stale query, dashboard refresh, metric change or unmount.
- A failed chart fetch shows a local error and retry instead of "no measurements". Retry is chart-only and uses the current metric code; if the metric is no longer selected, leave disabled. No new dependencies, translations, endpoints, or application-wide navigation.
- Preserve the exact four request-ownership factors: mounted, history generation, dashboard load generation and selected metric. Preserve current successful-value behavior; do not alter `setState` boundaries beyond what this patch needs.

## Verification and limits

- Source-only RED contract must fail on current HEAD because chartError is absent, then GREEN after implementation; update existing measurement-ownership smoke to require separation rather than the obsolete shared-error policy, keeping all ownership and APIs protected.
- Run all existing Patient Home source checks and the new chart contract using Node18. These checks do **not** run Dart futures or Flutter widgets; Dart analyzer/Flutter build, authenticated UI/clinical UAT remain NOT_RUN.
- Isolation: existing linked worktree, branch `candidate/v4-ci-admin-otp-catalog-20261107`, current base HEAD `430ec84`, exact three preexisting dirty user files untouched. No installs, Docker interaction (permission denied), production/V3 changes, push, merge or deployment. Forgejo remains authoritative.
