# CarePoint V4 Seventeenth Wave: Home Measurement Finite-Value Guard

Status: isolated candidate design; synthetic source-contract evidence only.

## Intent

Prevent Patient Home's Add Measurement dialog from closing as if an invalid non-finite measurement were accepted. Currently the Save callback in `apps/patient-mobile/lib/patient_home.dart` checks `double.tryParse` for null, metric code and unit, but does not check `isFinite`. Dart accepts `NaN`, `Infinity`, and `-Infinity` as non-null doubles; the later JSON encoding rejects non-finite numbers. The patient loses the open entry dialog and receives an error rather than correcting the value in place. This is an input UX issue, **not** evidence of an API validation bypass or persisted bad clinical data.

## Grounded source evidence

- `patient_home.dart:605–613`: Save parses with `double.tryParse(...)`, rejects null/empty selection, then calls `Navigator.pop(dialogContext, true)`.
- `patient_home.dart:624–635`: accepted value is parsed again and submitted with metric, unit, observation timestamp and optional glucose context.
- `carepoint_api.dart:798–812,1065`: forwards measurement values into JSON encoding before HTTP dispatch; non-finite values are not serializable.
- Existing client precedent `patient_observation_stats.dart` rejects `parsed == null || !parsed.isFinite`; backend conversion likewise rejects non-finite values.

## Approaches considered

1. **Chosen: dialog-local validation.** Extend the existing null rejection to `value == null || !value.isFinite` before the accepted `Navigator.pop`. This preserves the form, localized validation, cancellation and all network call sites. Minimal one-line production edit and no API change.
2. API-client global finite check. Provides deeper shared defense but still runs after the Home dialog closes; does not fix the visible Home bug and would broaden the patch.
3. Backend-only enforcement. Already protects the observation engine against non-finite numbers, but cannot keep the Home dialog open when JSON encoding fails before dispatch.

## Acceptance criteria

1. Non-finite parses (`NaN`, signed `Infinity`) are rejected with the existing localized `invalidMeasurement` message and an early return; `Navigator.pop(dialogContext, true)` does not execute for these entries.
2. Empty/non-number values and missing metric/unit still use the existing rejection.
3. Finite values (including zero and negative if otherwise allowed by existing catalog/business rules) follow the unchanged accepted path; do not introduce arbitrary range changes.
4. Preserve current metric selection, recorded timestamp, glucose context, request-ownership guards, controller disposal, cancellation behavior and patient data flow.
5. Do not touch questionnaire, family profile, Finance routes, API persistence, shared measurement DTOs, schema or other apps.

## Scope and verification

- Production edit only: `apps/patient-mobile/lib/patient_home.dart`, inside Add Measurement Save callback.
- New dependency-free source-contract test only: `apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs`.
- Test executes under available Node 18 using actual Dart source extraction with fail-closed boundaries. Prove RED against current source, then GREEN after minimal guard. Test must verify guard precedes successful pop and retains existing localized error + return and finite submission fields. Include a negative mutation to demonstrate it catches removal of `isFinite`.
- Actual Flutter/Dart runtime, widget behavior, keyboard/paste input, authenticated API/DB integration and UAT remain **pending** and must not be marked PASS.

## Operational constraints

Use only the configured VPS SSH Gateway `vps-limited` for isolated candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`. Do not touch V3, deployments, services, databases, dependencies, build artifacts, remote Git origins or any `.env`/secret. Never inspect `.ci` contents, the three pre-existing dirty paths, forbidden workflow or forbidden Admin auth smoke. Only root stages and commits reviewed exact-path changes. No release claim.
