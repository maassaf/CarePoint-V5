# Transport Job Operations

## Goal
Consolidate Scheduled Transport Provider operations while preserving server lifecycle authority.

## Files
- modify `packages/mobile_core/lib/transport_api.dart`
- create `packages/mobile_core/lib/transport_job_operations.dart`
- modify `packages/mobile_core/lib/transport_workspace.dart`
- extend `packages/mobile_core/test/transport_mobile_test.dart`

## API wrappers
- `providerTransportAdvancedLifecycle(requestId)`
- equipment check POST
- route revision POST

## Screen
- lifecycle/readiness
- presentation-only stepper
- Crew/Unit readiness
- Equipment Check
- ETA
- Route Revision
- Tracking
- Destination Change
- Incident
- Handoff
- one primary next lifecycle action

## Lifecycle
ASSIGNED → EN_ROUTE → ARRIVED → TRANSPORTING → COMPLETED

No client-side skip.

## Scope
Scheduled Transport only.
Emergency Ambulance unchanged.

## Privacy
Do not expand advanced-lifecycle projection to expose Patient identity, route coordinates, addresses or callback phone.

## Tests
- advanced lifecycle GET
- equipment PASS/FAIL
- incompatible Unit rejection
- route revision
- privacy boundary
- exact next status
- Emergency unchanged
