# CarePoint V4 — B1 token rotation clears dependent context

**Decision:** B1 explicitly approved by project user on 2026-11-14, overriding the earlier B2 continuity suggestion. **Branch:** `policy/v4-b1-dependent-refresh-20261114`.

## Operational policy
A patient session rotation never silently transfers selected dependent authority to the new session. In the **same transaction** that retires S1 and creates S2, the API writes a `DEPENDENT_REVOKED` denial tombstone with no relationId for a prior dependent. This intentionally prevents `PatientContextService.current()` from falling back to SELF and prevents a dependent write against an unintended patient. Revoked/expired authority may still permit token renewal, but clinical access remains denied until **explicit patient context selection**; invalid guardian ownership aborts rotation.

The Flutter patient shell receives the successful rotation event, retires retained clinical widgets, invalidates in-flight response generations, hides patient data when a dependent was selected, and requires an explicit SELF or newly authorized dependent selection. A mutating request receiving an expired token is **not automatically replayed** after rotation when the Patient UI rotation callback is registered. GET requests can revalidate, but still pass server authorization.

## Verification
- Source-extracted B1 refresh and authority guard tests: **13/13 PASS**.
- Complete mandatory isolated source regression: **509/509 PASS, 36 files**. Log `/opt/carepoint-v4/validation/v4-policy-b1-source-regression-20261114-r3.log`.
- Real Flutter API client: **9/9 PASS**, including 401 rotation notification and no mutation replay.
- Real Patient context widget: **7/7 PASS**, including dependent tab teardown on rotation.
- Flutter Patient analyzer: **No issues found**. Log `/opt/carepoint-v4/validation/v4-policy-b1-flutter-20261114-r3.log`.
- No `pubspec.lock` changes retained.

## Remaining
PAT-NEG-01/02 remain **not UAT-verified**. A fresh, isolated exact-SHA Nest API with synthetic authenticated S1→S2 sessions, revoked authority and simultaneous requests must prove zero wrong-patient reads/writes and capture immutable clinical review evidence. No live V3/V4 identity/session state was touched.
