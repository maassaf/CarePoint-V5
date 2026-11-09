# CarePoint V4 — R27 Patient Home Medication State Truthfulness

## Intent and evidence

Patient Home must display medication reminders without claiming that none are active while its dashboard data is still loading or unavailable. At R26 candidate source, `reminders` starts empty and the card immediately renders `noMedicationReminders` on an empty enabled list; the atomic dashboard fetch may still be pending or may have failed. This is a bounded source-control-flow defect, not a reproduced patient-device incident.

The user's ongoing requirements include a Home Medication Reminder and preservation of the Schedule page. This change refines only those Home status messages; it does not create new medication or scheduling features.

## Approaches considered and ruling

1. **Use existing `_appointmentSnapshotReady` (chosen):** although named for appointments, it is reset on `_load()` and set true only after appointments, reminders and observations catalog have been decoded/assigned. Distinguish pending versus unavailable using existing `loading`. Minimal UI/localization change, no state duplication.
2. Add a medication-specific ready flag: clearer name but duplicates the atomic snapshot, risks diverging and increases test scope without evidence of independent reminder loading.
3. Branch only on `loading`: rejected because observation-history work may continue after the reminder snapshot is already ready, hiding valid reminders needlessly.

**Ruling:** accept option 1 as a narrow reversible candidate-only continuation of user-approved Patient Home work. No change to shared environment or production is authorized. The implementation stays reviewable before any push/deployment.

## Required behavior

- If `_appointmentSnapshotReady` is false and `loading` is true: show localized **Loading medication reminders…**; no empty-success message or stale reminder count/list.
- If `_appointmentSnapshotReady` is false and `loading` is false: show localized **Medication reminders are unavailable right now.**; do not present failure as successful emptiness.
- If snapshot is ready: keep existing enabled-reminders computation; show existing no-active-reminders text only for zero enabled reminders, otherwise existing count and up to three local-time rows.
- If chart measurements are separately loading/failed after the dashboard snapshot is ready, leave reminder contents based on the ready snapshot, independent of chart flags.
- Keep the existing **Manage medication reminders** CTA visible/enabled for all states, preserving `PatientMedicationRemindersPage`, session/locale forwarding and reload-on-return.
- Add the two status keys in all EN/ES/FR/AR `patientHomeText` maps, respecting inherited text direction and existing lookup. Localized copy approved as a candidate-only provisional presentation choice, subject to visual/language UAT:

| Locale | Loading | Unavailable |
| --- | --- | --- |
| EN | Loading medication reminders… | Medication reminders are unavailable right now. |
| ES | Cargando recordatorios de medicación… | Los recordatorios de medicación no están disponibles en este momento. |
| FR | Chargement des rappels de médicaments… | Les rappels de médicaments sont indisponibles pour le moment. |
| AR | جارٍ تحميل تذكيرات الأدوية… | تذكيرات الأدوية غير متاحة حاليًا. |

## Non-goals and evidence boundary

- No API/DB changes, medication intake/prescription logic, navigation, Schedule, Finance, Find Care, Home visit card, vitals chart, shared reminder page, new spinner/retry workflow, or style redesign.
- Current `_maps` conversion may tolerate a malformed API payload as empty; this change does not introduce strict schema validation or split atomic dashboard requests.
- Work only in linked candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, baseline `c6cb1be`; preserve three pre-existing user-dirty `.ci`/release ledger paths untouched, never inspect `.env` or secrets.
- Node18 source/model tests are not Dart execution, Flutter analyze/build/widget tests, actual patient API response, or UAT. All live checks remain **NOT_RUN**, with no push/merge/deployment or V3 impact.
