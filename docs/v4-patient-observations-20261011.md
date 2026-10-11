# CarePoint V4 patient experience improvements — 2026-10-11

Base release: b9f43a11159246bab6f32d25cb8bb1b663367e53. This feature branch is not deployed.

## Delivered in this branch
- Shared Flutter UI applies explicit locale direction, and sign-out mirrors for Arabic RTL. Compact action prevents overlap on smaller viewports.
- Patients can create a manual, patient-reported medication entry and an associated reminder without requiring a signed prescription. This does not fabricate or modify any professional prescription.
- Patient Home shows Health Alerts, Care Plans, Food Diary, My Nutrition Plan, Home Exercise Programme and Immunizations only if those features contain records. All have EN/ES/FR/AR labels and navigate to the existing workspaces.
- Failure to load an optional Home section does not block the main Home page.

## Validated locally
- Patient Flutter analyze: no issues.
- Existing chrome navigation and new Arabic RTL widget tests: 2 of 2 passed.
- Manual medication reminder API/interaction test: 1 passed.
- Empty and populated Home sections widget tests: 2 of 2 passed.

## Still pending (not part of this branch)
- Server-side payment/card authorization and insurer pre-authorization before beginning scheduled care/transport. Emergency treatment cannot be delayed by financial clearance; any bypass requires an audited exception.
- Per-professional and time-limited patient-approved access to clinical information, with audit and revocation.
- Professional profiles and verified patient ratings only after completion of a real appointment, with moderation, deduplication and privacy protections.
- Doctor and Other Provider period-filtered clinical and financial Home dashboards.
- Full Arabic translation coverage and RTL visual audit, including long and dynamic strings.
- Health Records admin configuration and entry-path UAT; transport-provider credential lifecycle UAT.

No production/V4 or V3 container, database, release tag, main branch, or entorno-v4 branch is modified by this feature branch.
