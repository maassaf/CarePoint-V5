# CarePoint V4 — transport GPS readiness and disposal reconciliation

Date: 2026-11-12. Branch:
`candidate/v4-gps-disposal-reconcile-20261112`.
Base: `44fb23c` (unreleased source-only ADM-02, SEC-05 and ADM-01
integration candidate). Cherry-picked the two earlier isolated transport
source commits `010ca79` and `922ba7c` with zero conflicts.

## Source behavior carried forward

- The transport patient-sharing start flow requires GPS readiness and
  does not start sending telemetry without an available position.
- Async tracking timeline, start and heartbeat continuations have
  widget-mounted checks before triggering new timers, state publication
  or heartbeat submission after disposal.
- Source-contract and Flutter widget test files are included; the latter
  are NOT_RUN here because Flutter SDK is unavailable.

## Evidence observed on combined branch

| Scope | Result |
| --- | --- |
| Source gate suite including ADM-02, SEC-05, ADM-01 and transport disposal | 157/157 PASS |
| Admin/Patient/API source regression smoke including healthcare ownership | 105/105 PASS |
| Transport provider split, location services, healthcare picker source scripts | 3 commands EXIT 0 |
| Cherry-pick and working-tree state | no conflicts, CLEAN |

The **262/262** count applies to source-only contract/behavior tests,
not clinical UAT, Flutter widget tests or actual transport GPS telemetry.
Native Dart analyzer/build and mounted/unmounted widget lifecycle are
still NOT_RUN, as are real HTTP/backend/database and authenticated UAT.

**SEC-04 remains OPEN**: the existing source checks do not prove
cross-generation isolation between old and newly authenticated sessions,
single-flight telemetry ownership or handling of a concurrent logout/
start race. Those require bounded runnable Flutter tests and server-side
authenticated checks. No release/production acceptance is granted.

No secret files, .env files, deployed apps, V3, databases or protected
branches were modified.
