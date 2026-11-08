# CarePoint V4 Patient Home — Chart Snapshot Readiness Gate

## User-visible bug

During initial dashboard load and manual refresh, `_load()` sets `loading=true`, `_appointmentSnapshotReady=false`, clears chart values and sets `chartLoading=false` while preserving the previous catalog. The vitals chart currently branches on `catalog.isEmpty` first and then chart history loading/error/empty. Before the dashboard's three requests finish, a cold start may show `noVitalTypes`, while a refresh with an old nonempty catalog may show `noMeasurements`, even though neither emptiness has been established by the latest snapshot.

## Approaches

1. **Selected: a pre-catalog pending snapshot branch.** In `_vitalsChartCard()`, before testing `catalog.isEmpty`, render a fixed-height loading spinner only when `loading && !_appointmentSnapshotReady`. This field is set true only after all three dashboard requests publish their current snapshot. Once published, existing history spinner, chart-local error, genuine empty and plotted-value branches continue unchanged. Both cold start and refresh of stale catalog avoid premature empty messages, without modifying async generations or APIs.
2. Extend inner history `chartLoading` condition to OR dashboard loading. Rejected because the cold start `catalog.isEmpty` branch takes priority, so the false `noVitalTypes` remains; also conflates two independent loading phases.
3. Introduce an additional separate chart-catalog readiness flag with more setters. Rejected for this small fix: existing `_appointmentSnapshotReady` already denotes all three dashboard requests committing together and is generation-guarded.

## Behavior and limits

- Initial or refresh pending main snapshot: show a spinner in the chart card, with no `noVitalTypes`, `noMeasurements`, chart error or outdated data. The metric dropdown is temporarily hidden until the current main snapshot commits, preventing user choices against a stale catalog while pending.
- After current dashboard snapshot commits: empty catalog still displays `noVitalTypes`; nonempty catalog invokes existing history fetch and its spinner; successful empty numeric history displays `noMeasurements`; failed history displays chart-local error and retry; successful values display the plot. The existing top-level global loading indicator and pull-to-refresh remain unchanged.
- On a failed main dashboard fetch, `loading` becomes false, `_appointmentSnapshotReady` stays false and the global dashboard error shows. The existing fallback chart empty state may still appear after that failure; this is an inherited separate UX issue, not covered by this pending-only fix. Do not mark dashboard failure as an empty success in test claims.
- No new API, translation key, record payload, dependency, shared error field, async generation, or other home card change. Existing `_loadGeneration`, `_measurementRequestGeneration`, `_metricSelectionGeneration` and `chartError` ownership remain as-is.

## Verification and isolation

- New Node18 source-only contract must fail on current HEAD for missing outer readiness gate; pass after minimal rendering change. Assert gate precedes catalog-empty and is exactly conjunctive; retain inner chartLoading → chartError → true empty ordering, pull-to-refresh, ownership and metric intent flows. Run existing seven Patient scripts; source contracts are not Flutter widget/runtime UAT.
- Work only in isolated linked worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, base `35d3cf1`; no new port/container, package install, V3/main, deploy, push or merge. Original three dirty user paths are excluded from reading/edit/stage. VPS only through VPS SSH Gateway node `vps-limited`.
