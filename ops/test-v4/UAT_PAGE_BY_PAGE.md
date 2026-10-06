# CarePoint V4 — Page-by-page Functional UAT Ledger

Live application release validated by this UAT: `901d9355d40ab7467a6467c0fae515a1f6db473a`

Environment: `entorno-v4`

Initial installer baseline: `7ee9f624c076524cd25e743c02534fdcfea13f63`

Current integration branch: `entorno-v4` (PR #18 to `main`)

Protected V3 reference: `71017fd54d853e5c9176694f3d84c576f42d019b`

Traceability note: the live application modules were page-by-page validated at the runtime SHA above. Later source/control commits add the persisted UAT closure, Doctor/Provider test-data coverage, reproducible V4 operations contracts, regression smoke updates, and the Transport constraint migration. Future redeployments must name an explicit validated 40-character target SHA.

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
| ADM-UAT-001 | Login | valid/invalid credentials, session creation, logout | PASS |
| ADM-UAT-002 | Dashboard / Home | cards load, navigation, no server errors | PASS |
| ADM-UAT-003 | Users / Patients | list, search, filters, pagination, open/edit allowed fields | PASS |
| ADM-UAT-004 | Doctors | list, search, profile, state, specialty/credential visibility | PASS |
| ADM-UAT-005 | Other Providers | list, category, profile, state, credential visibility | PASS |
| ADM-UAT-006 | Provider onboarding queue | pending/request-changes/approval actions and queue removal | PASS |
| ADM-UAT-007 | Credential Review Queue | actions visible; processed items leave queue; documents remain in profile | PASS |
| ADM-UAT-008 | Admin Center / credential governance | VALID, EXPIRING_SOON, EXPIRED, REJECTED, REVOKED behavior | PASS |
| ADM-UAT-009 | Medical specialties | CRUD, validation, active/inactive behavior | PASS |
| ADM-UAT-010 | Provider categories | CRUD, family/capability data, active/inactive behavior | PASS |
| ADM-UAT-011 | Measurement units | CRUD and validation | PASS |
| ADM-UAT-012 | Observation types | CRUD/version visibility and validation | PASS |
| ADM-UAT-013 | Session Response Queue | list, action behavior, 10-item pagination | PASS |
| ADM-UAT-014 | Security Audit Stream | records visible, filters, 10-item pagination | PASS |
| ADM-UAT-015 | Appointments / operations | search, detail, modality/status visibility | PASS |
| ADM-UAT-016 | Payments / refunds | synthetic gateway state, no real payment attempt | PASS |
| ADM-UAT-017 | Transport operations | scheduled/emergency visibility and action boundaries | PASS |
| ADM-UAT-018 | Fleet / Units | list/detail/readiness data | PASS |
| ADM-UAT-019 | Crew | list/detail/assignment data | PASS |
| ADM-UAT-020 | Dispatch Board | scheduled transport state and assignments | PASS |
| ADM-UAT-021 | Transport reporting | report views/filtering with synthetic data | PASS |
| ADM-UAT-022 | Audit / reports | expected synthetic records and export boundaries | PASS |

## UAT-02 — Patient Web

Base URL: `https://patientv4.167.86.92.207.nip.io`

Evidence carried forward into this page-by-page ledger:
- live authenticated Patient server/API UAT: 54/54 meaningful checks PASS;
- Patient P1 acceptance and session inventory/revocation: PASS;
- current public login screen renders correctly and exposes Sign in / Register / locale controls;
- supplemental Patient fixtures now provide meaningful reminders, care plans, questionnaires, messages, emergency contacts, documents, education and a VERIFIED `pac001 -> pac002` dependent relation.

Browser note: the public Flutter boot produced a non-fatal `RenderBox was not laid out` console warning while the visible login screen rendered correctly. Re-test this warning on authenticated pages before closing PAT-UAT-002..019.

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
| DOC-UAT-001 | Login | valid/invalid login, session, logout | PASS |
| DOC-UAT-002 | Dashboard / queue | appointments load and navigation works | PASS |
| DOC-UAT-003 | Availability | create/edit/remove future availability | PASS |
| DOC-UAT-004 | Appointment detail | patient context, modality, status, allowed actions | PASS |
| DOC-UAT-005 | Patient Summary | snapshot loads only for authorized treatment relationship | PASS |
| DOC-UAT-006 | Clinical Chart | read/write/sign/finalize boundaries preserved | PASS |
| DOC-UAT-007 | Previous consultation / changes | previous visit and changes-since-last-visit | PASS |
| DOC-UAT-008 | Telemedicine consultation | join/start/end synthetic session | PASS |
| DOC-UAT-009 | Prescription | create/send synthetic prescription | PASS |
| DOC-UAT-010 | Lab / diagnostic request | create order and patient visibility | PASS |
| DOC-UAT-011 | Follow-up | create/track follow-up when applicable | PASS |
| DOC-UAT-012 | Billing / compensation view | synthetic financial state only | PASS |

## UAT-04 — Other Provider Web

Base URL: `https://providerv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| PRV-UAT-001 | Login | valid/invalid login, session, logout | PASS |
| PRV-UAT-002 | Dashboard / appointments | assigned work loads correctly | PASS |
| PRV-UAT-003 | Availability | create/edit future availability where supported | PASS |
| PRV-UAT-004 | Patient Snapshot | aggregate-first workspace loads with appointment context | PASS |
| PRV-UAT-005 | Capability restriction | CAPABILITY_NOT_GRANTED shown without hidden counts | PASS |
| PRV-UAT-006 | Consent restriction | CONSENT_REQUIRED shown without leaking restricted data | PASS |
| PRV-UAT-007 | Observation trends | lazy-load only when opened | PASS |
| PRV-UAT-008 | Questionnaire summary | lazy-load and no raw-answer leakage | PASS |
| PRV-UAT-009 | Nursing workflow | capability-gated workflow where category supports it | PASS |
| PRV-UAT-010 | Nutrition workflow | capability-gated workflow where category supports it | PASS |
| PRV-UAT-011 | Therapy workflow | capability-gated workflow where category supports it | PASS |
| PRV-UAT-012 | Service completion | completion/signature boundaries | PASS |

## UAT-05 — Transport Provider Web

Base URL: `https://transportproviderv4.167.86.92.207.nip.io`

| ID | Page / flow | Core checks | Status |
| --- | --- | --- | --- |
| TRN-UAT-001 | Login | transport provider authentication and logout | PASS |
| TRN-UAT-002 | Job list / workspace | scheduled jobs only; emergency remains separate | PASS |
| TRN-UAT-003 | Job Operations | lifecycle/readiness loads; patient privacy boundary preserved | PASS |
| TRN-UAT-004 | Crew / Unit readiness | assigned resources and readiness | PASS |
| TRN-UAT-005 | Equipment Check | PASS/FAIL and missing equipment behavior | PASS |
| TRN-UAT-006 | ETA | current ETA and recalculation | PASS |
| TRN-UAT-007 | Route Revision | reason + ETA update and idempotency behavior | PASS |
| TRN-UAT-008 | Tracking | telemetry/tracking state without unauthorized exposure | PASS |
| TRN-UAT-009 | Destination Change | governed destination update | PASS |
| TRN-UAT-010 | Incident | create/view incident while job is active | PASS |
| TRN-UAT-011 | Handoff | allowed only at valid lifecycle states | PASS |
| TRN-UAT-012 | Lifecycle ASSIGNED → EN_ROUTE | exact next action only | PASS |
| TRN-UAT-013 | Lifecycle EN_ROUTE → ARRIVED | exact next action only | PASS |
| TRN-UAT-014 | Lifecycle ARRIVED → TRANSPORTING | exact next action only | PASS |
| TRN-UAT-015 | Lifecycle TRANSPORTING → COMPLETED | exact next action only | PASS |
| TRN-UAT-016 | Lifecycle skip attempt | server rejects illegal state skip | PASS |
| TRN-UAT-017 | Ground transport | unit/equipment constraints | PASS |
| TRN-UAT-018 | Air transport | air-specific provider/unit/equipment constraints | PASS |
| TRN-UAT-019 | Emergency Ambulance regression | remains a separate state machine/workflow | PASS |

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