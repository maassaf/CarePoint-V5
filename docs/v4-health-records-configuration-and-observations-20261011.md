# CarePoint V4 — Health Records configuration and functional audit
**Baseline:** b9f43a11159246bab6f32d25cb8bb1b663367e53; **date:** 2026-10-11; **status:** technical audit, not a production UAT certification.

## 1. Why certain Health Records cannot be added by patients
There is a deliberate distinction between patient-reported statements, professional-signed care, and external-source clinical records. Missing Add actions may reflect permissions, not simply missing UI. Do not allow a patient to invent signed prescriptions, diagnoses, lab findings or clinician-verified plans.

| Record | Existing backend capability | Writer / safe action |
|---|---|---|
| Allergies, problems, medication statements, procedures, implants, family and reproductive history | patient/clinical-profile/entries GET/POST/PATCH; typed payload validation in clinical-profile.engine.ts | Patient Add/Edit permitted, retain patient-reported provenance; clinician verifies separately |
| Hospitalizations and immunizations | patient/clinical-history/hospitalizations and immunizations GET/POST/PATCH | Patient Add/Edit already supported by API; ensure the form actions are visible |
| Observations / vitals | patient/observations and catalog; admin observations configuration | Patient-recorded or source-attested measurement; administer types and units |
| Food diary, symptoms | patient/food-diary and symptom journal | Patient Add, opt-in sharing |
| Medication reminders | patient/medication-reminders, backed by medication statement or signed order | Patient controls reminder; branch adds manual creation of patient-reported statement, not a prescription |
| Care plans, nutrition plans, home-exercise plans | patient/care-plans GET; provider care-plans POST/PATCH; patient task completion | Clinician authors plan; patient tracks compliance, not free-form clinical authorship |
| Prescriptions, signed orders, professional medication reconciliation | clinical orders/reconciliation modules | Authorized clinician; patient can view or request correction |
| Lab reports / imaging | lab and FHIR integration; document modules | Professional or verified external integration, with provenance |
| Clinical alerts | patient/clinical-alerts, admin clinical-config/alert-policies | Derived from clinical source/policy; patient views/acknowledges where supported |

## 2. Configuration paths for administrators
- Admin / Clinical Config / Profile Schema: field categories and schema controls (apps/admin/app/clinical-config/profile-schema/page.tsx).
- Admin / Clinical Config / Observations: measurements, units and metrics (apps/admin/app/clinical-config/observations/page.tsx).
- Admin / Clinical Config / Alert Policies: severity, thresholds and escalation (apps/admin/app/clinical-config/alert-policies/page.tsx).
- Admin / Care Plan Templates: clinician-approved template definitions.
- Admin / Master Data: specialties and reference catalogs.
- Admin / Integrations: laboratory, FHIR and medical device adapters.
- Admin / Transport Providers: existing dedicated management and professional credential queue (apps/admin/app/transport-providers/page.tsx), guarded by the transport feature flag. Test expiry, approval, revocation, credential documents and operational restrictions.

## 3. Required patient-record UX
Every subsection needs an explicit affordance indicating: Patient can add / Clinician only / Imported source / Request a correction. Display provenance, verification state, editor and update date. Do not silently mark patient-submitted clinical data as verified.

On the Patient Home screen, show only populated Health Alerts, Care Plans, Food Diary, Nutrition Plan, Home Exercise Programme, and Immunizations. Handle partial API failure by hiding an unavailable optional section without breaking Home. Translate all strings in EN/ES/FR/AR; test RTL and narrow viewports.

## 4. Payment/insurance-before-service requirement — P0, not yet certified
For all non-emergency telehealth, clinic, home visit and scheduled transport, create server-side financial clearance at actual service-start boundaries, not only at booking.
- Card: confirmed gateway settlement or accepted authorization under a documented payment policy, never a frontend flag or card number.
- Insurance: active policy and eligibility plus approved prior authorization when required, service coverage, and resolved patient copayment; eligibility alone is not clearance.
- Refuse fulfillment with an actionable structured reason: PAYMENT_REQUIRED, COVERAGE_PENDING, AUTHORIZATION_DENIED, CO_PAY_PENDING, CLEARANCE_EXPIRED.
- Check on telehealth join/start, clinic encounter start, home-service start, and scheduled transport dispatch/boarding. Recheck after refund, policy lapse or cancellation. Audit decisions with an idempotency key.
- Do not withhold time-critical emergency ambulance service for payment: audited deferred financial handling according to local law and clinical policy.
- Test gateway retry, webhook replay, revoked policy, partial payment, identity mismatch, race conditions, cancelled appointment, and emergency exception.
**Verification:** a billing intent, eligibility and prior-authorization modules exist, but no universal server-enforced pre-service gate has been verified yet.

## 5. Ratings and patient-selected clinical grants — P1
Professional profiles should expose public provider details and aggregate reviews. Only a patient with a completed AND delivered appointment involving the same professional may submit one verified review for that visit, with edit/moderation/audit controls. Block reviews on pending, cancelled and no-show appointments.

Patient must be able to grant and revoke a time-limited, minimum-necessary clinical record scope to an approved doctor/other provider before or after care. Existing temporary sharing is a foundation, not yet proof of granular professional access. Log every clinical access and enforce revocation immediately.

## 6. Doctor/other-provider Home — P1
Shared dashboard with 7/30/365-day filters, completed visits by modality, upcoming visits, gross settled revenue, actual payouts received, net after recorded refunds/posted CarePoint fees, available vs pending payout balance, and actual CarePoint retention percentage when posted fee evidence exists. Group by currency and state periods. Do not invent missing fee rates or compute totals using a truncated 500-row ledger.

## 7. Release and UAT criteria
Keep V3 and running V4 unchanged during review. Use isolated feature branches and green CI before integration. Include Arabic RTL, roles and consent boundaries, payment negative tests, transport certification lifecycle, image provenance, and rollback readiness.
