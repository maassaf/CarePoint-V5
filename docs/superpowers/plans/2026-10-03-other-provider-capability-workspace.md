# Other Provider Capability Workspace

## Goal
Upgrade the existing Patient Snapshot to consume the full capability-workspace aggregate.

## Main files
- `packages/mobile_core/lib/other_provider_patient_snapshot.dart`
- `packages/mobile_core/test/other_provider_patient_snapshot_test.dart`

## Behavior
Initial load:
`otherProviderCapabilityWorkspace(patientId, contextType:'APPOINTMENT', contextId:appointmentId)`

Lazy detail only:
- observation trends
- questionnaire summary

## Required states
- AVAILABLE
- RESTRICTED / CAPABILITY_NOT_GRANTED
- RESTRICTED / CONSENT_REQUIRED
- authorized-but-empty

Do not reveal hidden counts.

## Preserve existing launchers
Nursing, Nutrition, Physiotherapy, Field Media and Service Completion remain in their existing capability-gated locations.

## Tests
- appointment context forwarded
- capability restriction explicit
- consent restriction explicit
- no initial detail calls
- lazy trends
- safe no-automated-inference presentation
