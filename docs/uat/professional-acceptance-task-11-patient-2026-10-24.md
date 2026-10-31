# CarePoint V4 — Task 11: patient-facing professional acceptance

Date: 2026-10-24

Scope: `feature/v4-professional-acceptance`, independent worktree only.

Target: Flutter patient experience through `packages/mobile_core/lib/care_visits.dart`.

Deployment: **not performed**. V3, `main`, `Entorno-V4`, ports, services and databases remain unchanged.

## Acceptance and financial clearance are separate

The existing patient `GET /bookings/me` endpoint is enriched by the backend care-start evaluator. No additional patient endpoint or client-side API contract was added.

| Server field | UI interpretation | Safety behavior |
| --- | --- | --- |
| `professionalDecisionStatus` = `PENDING` | Awaiting professional acceptance | No care start, no video preflight |
| `professionalDecisionStatus` = `ACCEPTED` | Accepted by professional | Still requires finance and the server start verdict |
| `professionalDecisionStatus` = `DECLINED` | Declined by professional | No care start; surface compensation separately |
| `professionalDecisionStatus` missing | Historical status not recorded | No permission inferred |
| `financialClearance.cleared` = true | Financially cleared (including insured 100% copay-free cases) | No automatic start permission |
| `financialClearance.cleared` = false/missing | Pending/unknown financial clearance | No care start |
| `compensationStatus` | Pending/failed/partial/succeeded compensation | Separate status, no concealed refund state |
| `canStartCare` = true | Server has authorized start | Additional client fail-closed status, acceptance, finance checks |
| `canStartCare` = false/missing | Server has not authorized start | Disabled start action and localized `careStartReason` |

The telemedicine button is rendered only when all of the following hold:

1. `canStartCare == true` from the authenticated, patient-scoped backend response;
2. `professionalDecisionStatus == ACCEPTED`;
3. `financialClearance.cleared == true`;
4. appointment `status == CONFIRMED`, `modality == TELEMEDICINE`.

This is a **presentation guard**, not a replacement for server authorization. Token issuance and clinical start remain protected by server-side eligibility checks. Clinic and home visit appointments show the same independent status chips and explanatory gate reason; their start actions remain professional-side.

## Consent and readiness without a deadlock

`canStartCare` for video also requires telehealth consent and readiness. A different **Prepare telemedicine** action is displayed *only after* professional acceptance and financial clearance, even if video start remains disabled. This lets patients reach the existing telehealth preparation flow; joining still uses the existing server-guarded pathway. Patients pending professional acceptance or finance do not receive that preparation shortcut.

## Locales and safety

- Explicit patient-facing translations cover English, Spanish, French and Arabic, with parent RTL direction for Arabic.
- Raw backend reason strings are not displayed; known eligibility reason codes have localized explanations. Unknown codes use a safe generic message.
- Historical/missing financial data fail closed. The patient UI does not create or collect a second payment when an insurer's authorization is already cleared.
- A list-fetch error shows the existing localized failure component and a retry action; it never exposes an available care-start action.

## Validation evidence and remaining gate

Test source: `packages/mobile_core/test/patient_professional_status_test.dart`.

Scenarios:

1. Paid, professional pending: chips separate, no start, no preflight.
2. Professional accepted, finance clear, server eligible: video action available.
3. Professional declined and refund pending: visible compensation, no start.
4. Insurance cleared with zero copay, consent required: no duplicate payment, blocked start, preparation available.
5. Appointments API temporarily unavailable: localized error, retry, no start from stale/absent data.
6. Arabic RTL on narrow screen: chips remain distinct and layout is valid.
7. Accepted home visit: finance and professional statuses remain separate, without video-entry actions.

Validated with Flutter **3.47.2** in the isolated CI image:

- `packages/mobile_core`: **235/235 tests PASS** (including **7/7** scenarios above), `flutter analyze --no-pub` with **0 issues**.
- `apps/patient-mobile`: **2/2 tests PASS**, `flutter analyze --no-pub` with **0 issues**.
- Patient dependencies resolved from the **existing pinned lockfile** with `flutter pub get --enforce-lockfile`; no dependency upgrades were applied.

The isolated Git commit and online authenticated UAT evidence remain separate gates. These unit/widget tests do **not** imply production/UAT acceptance; no services were deployed or enabled.
