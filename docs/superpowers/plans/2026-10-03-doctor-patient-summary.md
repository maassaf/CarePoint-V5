# Doctor Patient Summary

## Goal
Add a read-oriented Doctor Patient Summary without creating a second Clinical Chart.

## Files
- create `packages/mobile_core/lib/doctor_patient_summary.dart`
- create `packages/mobile_core/test/doctor_patient_summary_test.dart`
- modify `packages/mobile_core/lib/provider_workspace.dart`
- modify `packages/mobile_core/lib/clinical_record.dart`

## Data source
GET `/doctor/patients/:patientId/snapshot`

## Screen
- Patient/context header
- previous consultation
- changes since last consultation
- Health Profile
- Clinical Profile
- questionnaires
- observations
- restricted sections
- safety metadata

## Entry points
- Doctor appointment card
- Doctor Clinical Chart AppBar

## Hard boundary
Summary is read/navigation only.
ClinicalRecord remains the write/sign/finalize/addendum surface.

## Tests
- available sections
- no previous consultation
- restricted sections
- 403 treatment relationship
- no automated inference
- Doctor-only visibility
