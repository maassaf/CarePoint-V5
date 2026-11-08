# Patient Home Appointment Snapshot State — Design

**Date:** 2026-11-08

## Intent

The Patient Home reminder must not assert there are no upcoming visits until the appointment snapshot has loaded successfully. A pending or failed load is an unknown state, not an empty schedule. Retain the unconditional Open Visits action from the preceding candidate fix.

## Diagnosis and boundaries

The widget starts `appointments` as `[]` while `loading` is true. It fetches appointments, medication reminders and observation catalog with one `Future.wait`; only if all resolve does it assign appointments. A failed dependency leaves the array empty, and the reminder currently renders `noUpcomingVisit` unconditionally whenever `_nextAppointment` is null. Observation-history failures can set the shared `error` after an otherwise successful appointment snapshot, so using `error == null` as the signal would be wrong.

## Approaches

1. **Selected: explicit appointment snapshot readiness state.** Reset it when a Home refresh starts and mark it ready only when the three initial responses were decoded and applied. Render localized loading/unavailable wording until ready; then render the original no-upcoming or populated visit branch. Keep the Visits CTA unconditional.
2. Gate the empty message on the shared `error` alone. Rejected because observation-history errors do not invalidate the appointment snapshot.
3. Refactor `Future.wait` into independently managed requests. Rejected as broad change to data loading and error semantics; could be revisited separately with real Flutter integration tests.

## User-visible behavior

- Initial load or explicit retry: show a localized upcoming-visit loading message, never `noUpcomingVisit` while snapshot status is unknown.
- Initial appointment/reminder/catalog failure: show localized unavailable wording; preserve the existing error banner/retry and Open Visits button. Never falsely assert an empty schedule.
- All initial requests succeed with zero eligible future visits: show the existing `noUpcomingVisit` translation.
- Successful populated appointment response: show the original appointment name, provider, date and Open Visits.
- Subsequent observation-history failure: keep a previously successful appointment snapshot ready, even though the generic error banner may appear.
- Stale appointment display while refreshing is intentionally suppressed until current snapshot confirmation. Existing appointment data is not cleared from storage; it is only not presented as current during refresh.

## Constraints and verification

- Change only `apps/patient-mobile/lib/patient_home.dart` and a single focused standalone source-contract regression test. No API, model, permissions, schedule filtering or navigation changes. No extra dependencies or `.env`.
- Keep existing isolated worktree and NetCTC identity; do not touch V3, live services, main, protected/dirty files, or Git remotes; no push, merge or deployment.
- Node18 source-structure RED→GREEN is not Flutter rendering, network/error timing or navigation UAT. Genuine Flutter futures/widget tests remain NOT_RUN until a compatible environment is designated.
