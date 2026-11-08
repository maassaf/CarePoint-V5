# CarePoint V4 eighth-wave design: metadata status and dashboard failure states

Date: 2026-11-08. Candidate baseline: `7bf462513b728c448662ed4bbd2fe2876f71b530` on `candidate/v4-ci-admin-otp-catalog-20261107`.

## Constraints and invariants

- Change only the isolated V4 candidate worktree. Do not deploy, push, merge or modify V3, live services, environment files, dirty user-owned files, or protected workflow/auth files.
- Preserve existing UI paths and business workflows. All development documentation is English. Run dependency-free Node 18 source/model checks where possible, and label Dart/Flutter, Node 22, and authenticated UAT as not run.
- Distinguish source/model regression evidence from real compiled/runtime execution.

## Decision A: observation-type metadata must not change activation

`ObservationService.updateMetric()` accepts an `active` field and coerces it with `Boolean(...)`; the JSON value `"false"` consequently activates an observation type. The dedicated `/status` route already validates a real boolean and the Admin UI already uses that route for activation. The related measurement-unit metadata path rejects an own `active` property before its first database access.

Chosen design: mirror the measurement-unit contract in `updateMetric`. Treat nullish details as an empty metadata edit; reject arrays, primitives and any own `active` property with a `BadRequestException` before lookup/write. Remove `active` from `UpdateMetricInput` and metadata update projection. Keep code/category/labels normalization, referenced-code conflict checks, version include, missing-record response, and `setMetricActive` unchanged. An external integration sending `active` in metadata PATCH must use `/status` instead; known Admin UI callers already comply. This is not a permissions bypass: both routes remain protected by the same catalog-management capability.

Rejected alternatives: `Boolean(...)` coercion with stricter type checks still leaves duplicate state-change APIs; silently stripping `active` hides attempted changes and ambiguously reports success; globally changing all request validation expands the scope.

## Decision B: dashboard batch failure is not an empty measurements result

`_load()` clears chart values and resets `_appointmentSnapshotReady` while it requests appointments, reminders and metric catalog in one batch. A failed batch ends with `error != null`, `loading == false`, readiness false. The chart's existing pending branch then falls through to `noVitalTypes` on initial failure or `noMeasurements` after a refresh with retained catalog.

Chosen design: directly after the chart's existing pending spinner, show no chart body when `error != null && !_appointmentSnapshotReady`. The existing top-level dashboard error banner and `_load()` retry remain visible. Only after successful snapshot publication may the chart render genuine catalog or history empty states. Keep history loading/error/retry, selected-metric generation ownership, and the pending-spinner condition intact. Avoid reusing appointment-specific unavailable text and adding four new locale keys solely for this suppression state.

Rejected alternatives: use stale chart history (requires cache/ownership semantics beyond presentation scope); add an unrelated chart retry to a failed dashboard batch; change the existing valid-empty strings.

## Verification and review gates

1. Record baseline state and protected dirty paths without reading them.
2. Add focused source/model regression(s) and demonstrate RED against baseline.
3. Implement one domain at a time; demonstrate GREEN with existing focused scripts, then review each narrowly scoped diff.
4. Run the selected source-only regression suite and `git diff --check` restricted to committed changes; conduct independent whole-wave review.
5. Keep Flutter/Dart, Node 22 and authenticated UAT NOT_RUN until an authorized supported runtime is available. No release claims based solely on source checks.
