# Patient Health Overview

## Goal
Make Health Record action-first using the existing Patient Health Summary aggregate.

## Files
- create `packages/mobile_core/lib/patient_health_overview.dart`
- create `packages/mobile_core/test/patient_health_overview_test.dart`
- modify `apps/patient-mobile/lib/main.dart`

## Data source
GET `/patient/health-summary`

The client must not send a patientId; backend resolves SELF vs DEPENDENT.

## Priority
1. ACTION_REQUIRED alerts
2. ACTION_REQUIRED questionnaire
3. medications/refills
4. observations/glucose
5. Care Plan
6. devices
7. Clinical Timeline deep link

## Integration
Health Record opens Health Overview.
Timeline remains a detail action.
Home stays unchanged in this phase.

## Tests
- exact no-patientId request
- server-driven SELF/DEPENDENT context
- ACTION_REQUIRED ordering
- EMPTY != RESTRICTED
- refill count
- detail callbacks
