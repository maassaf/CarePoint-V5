# CarePoint V4 Patient Home — Measurement History Ownership

## Intent

Prevent an old observation-history request from publishing a chart, error or loading completion after a newer metric selection/history query or dashboard refresh. Existing `_loadGeneration` guards the dashboard batch but not the history query it starts.

## Alternatives

1. **Selected: independent history generation plus dashboard generation and metric-code checks.** Each `_loadMeasurements(code)` has a monotonically increasing request identity and captures the owning dashboard generation. Every completion requires current request, current dashboard, selected metric, and mounted. On new dashboard refresh invalidate chart busy/data promptly; clear stored history when a new history request begins, preventing old values from appearing under new metric units if the fetch fails.
2. Gate only by `selectedMetric == code`. Rejected: A→B→A queries can still arrive out of order for the same code.
3. Unify chart, appointments and record operations under one global token. Rejected: metric selection would incorrectly cancel otherwise valid appointment/reminder loads; larger change to clinical workflows.

## Behavior

- Add `int _measurementRequestGeneration = 0` to Patient Home State. At `_loadMeasurements(code)` entry, return if unmounted or code differs from current `selectedMetric`; increment local history generation and capture `_loadGeneration`.
- A local ownership predicate requires mounted, current history generation, current dashboard generation and matching metric code. Guard history success, catch and finally independently. All stale outcomes become inert.
- At new dashboard `_load` start, set `chartLoading = false` and clear `measurements` alongside the existing loading/readiness/error reset, since prior chart work is now superseded and may no longer clear its own busy state.
- When history fetch starts, set `chartLoading=true` and `measurements=[]` together, including the record-success and refreshed fallback-selection paths. This prevents old values from appearing in new-unit charts if history fetch fails. The dropdown's existing clear remains harmless.
- Preserve `Future.wait`, API calls, record mutation and success toast behavior, locales, appointment snapshot, selection policy and navigation. A late record-success may still select its saved metric; that separate UX ordering remains unchanged.

## Verification and risks

Write a focused source-only RED→GREEN Node18 smoke for history request identity, all completion guards, dashboard invalidation/reset and chart data clearing. Optionally run a clearly labeled JS deferred-promise model; it does not execute Dart. Re-run existing Patient Home source checks. Flutter/widget/device and authenticated UAT remain NOT_RUN without Flutter. Risk if choice is wrong: a new dashboard refresh deliberately hides old chart data before fresh history is available; this is preferable to stale values under a changed metric.
