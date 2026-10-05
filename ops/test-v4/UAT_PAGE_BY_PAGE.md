# CarePoint V4 — Page-by-page Functional UAT Ledger

Release under test: `7ee9f624c076524cd25e743c02534fdcfea13f63`

Environment: `entorno-v4`

Initial installer baseline: `7ee9f624c076524cd25e743c02534fdcfea13f63`

Current live API/runtime image: `f110b4e4a9012269c59e24387da92328b29866bb`

Current V4 source/control + test-data source: `2b392dc1c5c8145eea9de5b87e90f3d696dc09e0`

The delta after the live runtime SHA is CI/test-data tooling and synthetic fixture generation only; the active API application modules remain those of the live runtime image.

Rule: **Do not execute UAT against V3.**

## Status vocabulary

- NOT_STARTED
- IN_PROGRESS
- PASS
- FAIL
- BLOCKED
- NOT_APPLICABLE

Severity for defects:

- P0 — system unusable, data corruption/security boundary failure, or critical workflow impossible
- P1 — major workflow broken with no acceptable workaround
- P2 — functional defect with workaround
- P3 — cosmetic/usability/localization issue

## UAT-00 — environment and release identity

| ID | Page / check | Expected | Status |
| --- | --- | --- | --- |
| UAT-0001 | V4 API local health | `/api/v1/health` and `/api/v1/health/ready` respond successfully on port 4400 | PASS |
| UAT-0002 | V4 release identity | API reports the deployed runtime SHA; control/data source SHAs are recorded above | PASS |
| UAT-0003 | V4 public HTTPS | six V4 domains respond over HTTPS | PASS |
| UAT-0004 | V3 no-touch evidence | V3 Git HEAD and running container identities match the protected snapshot | PASS |
| UAT-0005 | Synthetic patient login | `pac001@carepoint.test` authenticates | PASS |
| UAT-0006 | Admin login | `admin@carepoint.test` authenticates or produces the expected MFA challenge | PASS |

## UAT-01 — Admin Web

Base URL: `https://adminv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| ADM-UAT-001 | Login | valid/invalid credentials, session creation, logout | NOT_STARTED |
| ADM-UAT-002 | Dashboard / Home | cards load, navigation, no server errors | NOT_STARTED |
| ADM-UAT-003 | Users / Patients | list, search, filters, pagination, open/edit allowed fields | NOT_STARTED |
| ADM-UAT-004 | Doctors | list, search, profile, state, specialty/credential visibility | NOT_STARTED |
| ADM-UAT-005 | Other Providers | list, category, profile, state, credential visibility | NOT_STARTED |
| ADM-UAT-006 | Provider onboarding queue | pending/request-changes/approval actions and queue removal | NOT_STARTED |
| ADM-UAT-007 | Credential Review Queue | actions visible; processed items leave queue; documents remain in profile | NOT_STARTED |
| ADM-UAT-008 | Admin Center / credential governance | VALID, EXPIRING_SOON, EXPIRED, REJECTED, REVOKED behavior | NOT_STARTED |
| ADM-UAT-009 | Medical specialties | CRUD, validation, active/inactive behavior | NOT_STARTED |
| ADM-UAT-010 | Provider categories | CRUD, family/capability data, active/inactive behavior | NOT_STARTED |
| ADM-UAT-011 | Measurement units | CRUD and validation | NOT_STARTED |
| ADM-UAT-012 | Observation types | CRUD/version visibility and validation | NOT_STARTED |
| ADM-UAT-013 | Session Response Queue | list, action behavior, 10-item pagination | NOT_STARTED |
| ADM-UAT-014 | Security Audit Stream | records visible, filters, 10-item pagination | NOT_STARTED |
| ADM-UAT-015 | Appointments / operations | search, detail, modality/status visibility | NOT_STARTED |
| ADM-UAT-016 | Payments / refunds | synthetic gateway state, no real payment attempt | NOT_STARTED |
| ADM-UAT-017 | Transport operations | scheduled/emergency visibility and action boundaries | NOT_STARTED |
| ADM-UAT-018 | Fleet / Units | list/detail/readiness data | NOT_STARTED |
| ADM-UAT-019 | Crew | list/detail/assignment data | NOT_STARTED |
| ADM-UAT-020 | Dispatch Board | scheduled transport state and assignments | NOT_STARTED |
| ADM-UAT-021 | Transport reporting | report views/filtering with synthetic data | NOT_STARTED |
| ADM-UAT-022 | Audit / reports | expected synthetic records and export boundaries | NOT_STARTED |

## UAT-02 — Patient Web

Base URL: `https://patientv4.167.86.92.207.nip.io`

Evidence carried forward into this page-by-page ledger:
- live authenticated Patient server/API UAT: 54/54 meaningful checks PASS;
- Patient P1 acceptance and session inventory/revocation: PASS;
- current public login screen renders correctly and exposes Sign in / Register / locale controls;
- supplemental Patient fixtures now provide meaningful reminders, care plans, questionnaires, messages, emergency contacts, documents, education and a VERIFIED `pac001 -> pac002` dependent relation.

Patient closure evidence — 2026-10-05:
- live authenticated Patient server/API UAT: 54/54 meaningful checks PASS across Home, Find Care, Visits, Health Record, Account & Security, Clinical Timeline, Orders/Documents, reminders/intake, questionnaires, observations/trends, Clinical Profile, Emergency Card, Finance/Insurance, communications and Medical Transport;
- Patient P1 acceptance, session inventory/revocation, MFA, notifications and consent: PASS;
- F2 Patient journeys: 27/27 PASS in the live V4 API runtime;
- targeted Patient contracts for history, vitals/context, refills, questionnaires, Care Plans, Clinical Alerts, dependents, extended profile, emergency card and transport: PASS;
- merged Patient alert/refill fixtures: main `2b392dc1c5c8145eea9de5b87e90f3d696dc09e0`; corrected candidate head `3eb99a7edc1ca7b328f38aa257557ae7a2b6e551` passed 21/21 workflows;
- public browser render smoke with Playwright locale `en-US`: Admin + Patient + Doctor + Provider + Transport 5/5 PASS, zero console errors, page errors and request failures.
- the earlier `Incorrect locale information provided` / apparent Flutter render failure was a test-harness artifact caused by headless Chromium exposing invalid `navigator.language=en-US@posix`; CarePoint is not changed for this.

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| PAT-UAT-001 | Login / OTP | login, displayed test OTP where applicable, logout | PASS |
| PAT-UAT-002 | Home | earliest appointment reminder, medication reminder, vital graph, add measurement | PASS |
| PAT-UAT-003 | Find Care | search/filter care options and open provider/service details | PASS |
| PAT-UAT-004 | Schedule | availability, modality, date/time selection, booking validation | PASS |
| PAT-UAT-005 | Appointment detail | status, provider, modality, cancellation/reschedule boundaries | PASS |
| PAT-UAT-006 | Telemedicine visit entry | launch only when allowed; synthetic provider behavior | PASS |
| PAT-UAT-007 | Health Record / Health Overview | ACTION_REQUIRED priority, EMPTY vs RESTRICTED, navigation callbacks | PASS |
| PAT-UAT-008 | Clinical Timeline | historical entries and detail navigation | PASS |
| PAT-UAT-009 | Measurements / vitals | add/view Temp, HR, RR, BP, SpO2, glucose, pain where supported | PASS |
| PAT-UAT-010 | Medications / refills | list, refill status/count, allowed actions | PASS |
| PAT-UAT-011 | Questionnaires | requested questionnaire, completion and status | PASS |
| PAT-UAT-012 | Care Plans | visibility and detail | PASS |
| PAT-UAT-013 | Clinical Alerts | ACTION_REQUIRED visibility and safe presentation | PASS |
| PAT-UAT-014 | Dependents / family context | switch SELF/DEPENDENT; backend-selected patient context | PASS |
| PAT-UAT-015 | Profile / Medical profile | personal/clinical data sections and safe edit boundaries | PASS |
| PAT-UAT-016 | Account & Security | reorganized actions, password/session/security flows | PASS |
| PAT-UAT-017 | Finance | top Account shortcut; finance removed from main menu if specified | PASS |
| PAT-UAT-018 | Scheduled Transport | request/details/status where feature enabled | PASS |
| PAT-UAT-019 | Emergency Ambulance | emergency flow remains separate from scheduled transport | PASS |

## UAT-03 — Doctor Web

Base URL: `https://doctorv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| DOC-UAT-001 | Login | valid/invalid login, session, logout | NOT_STARTED |
| DOC-UAT-002 | Dashboard / queue | appointments load and navigation works | NOT_STARTED |
| DOC-UAT-003 | Availability | create/edit/remove future availability | NOT_STARTED |
| DOC-UAT-004 | Appointment detail | patient context, modality, status, allowed actions | NOT_STARTED |
| DOC-UAT-005 | Patient Summary | snapshot loads only for authorized treatment relationship | NOT_STARTED |
| DOC-UAT-006 | Clinical Chart | read/write/sign/finalize boundaries preserved | NOT_STARTED |
| DOC-UAT-007 | Previous consultation / changes | previous visit and changes-since-last-visit | NOT_STARTED |
| DOC-UAT-008 | Telemedicine consultation | join/start/end synthetic session | NOT_STARTED |
| DOC-UAT-009 | Prescription | create/send synthetic prescription | NOT_STARTED |
| DOC-UAT-010 | Lab / diagnostic request | create order and patient visibility | NOT_STARTED |
| DOC-UAT-011 | Follow-up | create/track follow-up when applicable | NOT_STARTED |
| DOC-UAT-012 | Billing / compensation view | synthetic financial state only | NOT_STARTED |

## UAT-04 — Other Provider Web

Base URL: `https://providerv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| PRV-UAT-001 | Login | valid/invalid login, session, logout | NOT_STARTED |
| PRV-UAT-002 | Dashboard / appointments | assigned work loads correctly | NOT_STARTED |
| PRV-UAT-003 | Availability | create/edit future availability where supported | NOT_STARTED |
| PRV-UAT-004 | Patient Snapshot | aggregate-first workspace loads with appointment context | NOT_STARTED |
| PRV-UAT-005 | Capability restriction | CAPABILITY_NOT_GRANTED shown without hidden counts | NOT_STARTED |
| PRV-UAT-006 | Consent restriction | CONSENT_REQUIRED shown without leaking restricted data | NOT_STARTED |
| PRV-UAT-007 | Observation trends | lazy-load only when opened | NOT_STARTED |
| PRV-UAT-008 | Questionnaire summary | lazy-load and no raw-answer leakage | NOT_STARTED |
| PRV-UAT-009 | Nursing workflow | capability-gated workflow where category supports it | NOT_STARTED |
| PRV-UAT-010 | Nutrition workflow | capability-gated workflow where category supports it | NOT_STARTED |
| PRV-UAT-011 | Therapy workflow | capability-gated workflow where category supports it | NOT_STARTED |
| PRV-UAT-012 | Service completion | completion/signature boundaries | NOT_STARTED |

## UAT-05 — Transport Provider Web

Base URL: `https://transportproviderv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| TRN-UAT-001 | Login | transport provider authentication and logout | NOT_STARTED |
| TRN-UAT-002 | Job list / workspace | scheduled jobs only; emergency remains separate | NOT_STARTED |
| TRN-UAT-003 | Job Operations | lifecycle/readiness loads; patient privacy boundary preserved | NOT_STARTED |
| TRN-UAT-004 | Crew / Unit readiness | assigned resources and readiness | NOT_STARTED |
| TRN-UAT-005 | Equipment Check | PASS/FAIL and missing equipment behavior | NOT_STARTED |
| TRN-UAT-006 | ETA | current ETA and recalculation | NOT_STARTED |
| TRN-UAT-007 | Route Revision | reason + ETA update and idempotency behavior | NOT_STARTED |
| TRN-UAT-008 | Tracking | telemetry/tracking state without unauthorized exposure | NOT_STARTED |
| TRN-UAT-009 | Destination Change | governed destination update | NOT_STARTED |
| TRN-UAT-010 | Incident | create/view incident while job is active | NOT_STARTED |
| TRN-UAT-011 | Handoff | allowed only at valid lifecycle states | NOT_STARTED |
| TRN-UAT-012 | Lifecycle ASSIGNED → EN_ROUTE | exact next action only | NOT_STARTED |
| TRN-UAT-013 | Lifecycle EN_ROUTE → ARRIVED | exact next action only | NOT_STARTED |
| TRN-UAT-014 | Lifecycle ARRIVED → TRANSPORTING | exact next action only | NOT_STARTED |
| TRN-UAT-015 | Lifecycle TRANSPORTING → COMPLETED | exact next action only | NOT_STARTED |
| TRN-UAT-016 | Lifecycle skip attempt | server rejects illegal state skip | NOT_STARTED |
| TRN-UAT-017 | Ground transport | unit/equipment constraints | NOT_STARTED |
| TRN-UAT-018 | Air transport | air-specific provider/unit/equipment constraints | NOT_STARTED |
| TRN-UAT-019 | Emergency Ambulance regression | remains a separate state machine/workflow | NOT_STARTED |

## Defect evidence template

For each FAIL, capture:

```text
UAT ID:
Date/time:
Release SHA:
Application:
Page/URL:
Account:
Preconditions:
Steps:
Expected:
Actual:
Severity:
Reproducibility:
API endpoint/status:
Browser console:
Server/container log excerpt:
Screenshot/video:
GitHub issue:
Fix PR:
Retest result:
```

## First execution sequence

1. Complete UAT-0001 through UAT-0006.
2. Start Admin at ADM-UAT-001 and proceed sequentially.
3. Do not mark a page PASS until navigation into and out of the page is also verified.
4. Open a defect immediately for every reproducible P0/P1/P2 failure.
5. After a fix, redeploy a new candidate only to Entorno V4; never patch V3.
