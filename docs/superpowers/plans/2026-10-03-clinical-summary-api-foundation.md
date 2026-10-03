# Clinical Summary API Foundation

## Goal
Add minimal Flutter wrappers for existing aggregate endpoints. No backend changes.

## Files
- create `packages/mobile_core/lib/clinical_summary_api.dart`
- modify `packages/mobile_core/lib/carepoint_api.dart`
- create `packages/mobile_core/test/clinical_summary_api_test.dart`

## Interfaces
```dart
Future<Map<String,dynamic>> patientHealthSummary();
Future<Map<String,dynamic>> doctorPatientSnapshot(String patientId);
Future<Map<String,dynamic>> otherProviderCapabilityWorkspace(
  String patientId, {
  required String contextType,
  required String contextId,
});
```

## Endpoint mapping
- GET `/patient/health-summary`
- GET `/doctor/patients/:patientId/snapshot`
- GET `/provider/capability-workspace/:patientId?contextType=...&contextId=...`

## TDD
1. Failing path/query tests.
2. Verify failure.
3. Add Dart part/extension.
4. Implement wrappers only.
5. Focused tests.
6. Full mobile_core analyze/tests.
7. Existing backend smoke contracts.

## Security
- Patient call accepts no patientId.
- Other Provider always sends operational context.
- No client-side capability/authorization recreation.
