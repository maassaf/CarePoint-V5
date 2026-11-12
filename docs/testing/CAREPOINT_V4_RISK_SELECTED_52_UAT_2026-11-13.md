# CarePoint-V4 — risk-prioritized 52-case UAT revalidation

**Date:** 2026-11-13. **Case selection authorized by user.**
Historical UAT build: `901d9355d40ab7467a6467c0fae515a1f6db473a`.
Target candidate: `57b5b667109e2972e59be18657b5996edf639ea4`.
**Current status: 52 NOT_RUN, 0 PASS; PRIMARY_READY NOT_ESTABLISHED.**
This is a case selection, not execution or release acceptance.

The choice prioritizes exact build identity, protection of V3, login and OTP,
credential governance, dependent patient identity, consent, clinical data and
prescription workflows, refund integrity, transport privacy, air and emergency.
Do not merge this 52-case test with the independent 38-case negative matrix
or R7 65-case contract. All 90 historical PASS remain preserved.

| Area | Selected | Historical |
| --- | ---: | ---: |
| Infrastructure/V3 | 4 | 6 |
| Admin | 12 | 22 |
| Patient | 13 | 19 |
| Doctor | 8 | 12 |
| Other Provider | 6 | 12 |
| Transport Provider | 9 | 19 |
| **TOTAL** | **52** | **90** |

25 are P0 test execution priority and 27 P1, not live-defect severity.

## Exact selected UAT cases

### Infrastructure and V3 protection

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `UAT-0001` | V4 API local health | `/api/v1/health` and `/api/v1/health/ready` respond successfully on port 4400 | P1 |
| `UAT-0002` | V4 release identity | API reports the deployed runtime SHA; control/data source SHAs are recorded above | P0 |
| `UAT-0003` | V4 public HTTPS | six V4 domains respond over HTTPS | P1 |
| `UAT-0004` | V3 no-touch evidence | V3 Git HEAD and running container identities match the protected snapshot | P0 |

### Admin / credentials / clinical masters

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `ADM-UAT-001` | Login | valid/invalid credentials, session creation, logout | P1 |
| `ADM-UAT-003` | Users / Patients | list, search, filters, pagination, open/edit allowed fields | P1 |
| `ADM-UAT-004` | Doctors | list, search, profile, state, specialty/credential visibility | P1 |
| `ADM-UAT-005` | Other Providers | list, category, profile, state, credential visibility | P1 |
| `ADM-UAT-007` | Credential Review Queue | actions visible; processed items leave queue; documents remain in profile | P0 |
| `ADM-UAT-008` | Admin Center / credential governance | VALID, EXPIRING_SOON, EXPIRED, REJECTED, REVOKED behavior | P0 |
| `ADM-UAT-010` | Provider categories | CRUD, family/capability data, active/inactive behavior | P1 |
| `ADM-UAT-011` | Measurement units | CRUD and validation | P0 |
| `ADM-UAT-012` | Observation types | CRUD/version visibility and validation | P0 |
| `ADM-UAT-014` | Security Audit Stream | records visible, filters, 10-item pagination | P0 |
| `ADM-UAT-016` | Payments / refunds | synthetic gateway state, no real payment attempt | P0 |
| `ADM-UAT-020` | Dispatch Board | scheduled transport state and assignments | P1 |

### Patient / family / clinical context

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `PAT-UAT-001` | Login / OTP | login, displayed test OTP where applicable, logout | P1 |
| `PAT-UAT-002` | Home | earliest appointment reminder, medication reminder, vital graph, add measurement | P1 |
| `PAT-UAT-003` | Find Care | search/filter care options and open provider/service details | P1 |
| `PAT-UAT-004` | Schedule | availability, modality, date/time selection, booking validation | P1 |
| `PAT-UAT-007` | Health Record / Health Overview | ACTION_REQUIRED priority, EMPTY vs RESTRICTED, navigation callbacks | P0 |
| `PAT-UAT-009` | Measurements / vitals | add/view Temp, HR, RR, BP, SpO2, glucose, pain where supported | P0 |
| `PAT-UAT-010` | Medications / refills | list, refill status/count, allowed actions | P1 |
| `PAT-UAT-011` | Questionnaires | requested questionnaire, completion and status | P0 |
| `PAT-UAT-014` | Dependents / family context | switch SELF/DEPENDENT; backend-selected patient context | P0 |
| `PAT-UAT-015` | Profile / Medical profile | personal/clinical data sections and safe edit boundaries | P1 |
| `PAT-UAT-016` | Account & Security | reorganized actions, password/session/security flows | P0 |
| `PAT-UAT-018` | Scheduled Transport | request/details/status where feature enabled | P1 |
| `PAT-UAT-019` | Emergency Ambulance | emergency flow remains separate from scheduled transport | P1 |

### Doctor / clinical orders

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `DOC-UAT-001` | Login | valid/invalid login, session, logout | P1 |
| `DOC-UAT-004` | Appointment detail | patient context, modality, status, allowed actions | P1 |
| `DOC-UAT-005` | Patient Summary | snapshot loads only for authorized treatment relationship | P0 |
| `DOC-UAT-006` | Clinical Chart | read/write/sign/finalize boundaries preserved | P0 |
| `DOC-UAT-008` | Telemedicine consultation | join/start/end synthetic session | P1 |
| `DOC-UAT-009` | Prescription | create/send synthetic prescription | P0 |
| `DOC-UAT-010` | Lab / diagnostic request | create order and patient visibility | P0 |
| `DOC-UAT-012` | Billing / compensation view | synthetic financial state only | P0 |

### Other Provider / restricted access

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `PRV-UAT-001` | Login | valid/invalid login, session, logout | P1 |
| `PRV-UAT-004` | Patient Snapshot | aggregate-first workspace loads with appointment context | P0 |
| `PRV-UAT-005` | Capability restriction | CAPABILITY_NOT_GRANTED shown without hidden counts | P0 |
| `PRV-UAT-006` | Consent restriction | CONSENT_REQUIRED shown without leaking restricted data | P0 |
| `PRV-UAT-008` | Questionnaire summary | lazy-load and no raw-answer leakage | P0 |
| `PRV-UAT-012` | Service completion | completion/signature boundaries | P1 |

### Transport / dispatch / privacy

| Case ID | Historical page | Original expected behavior | Priority |
| --- | --- | --- | --- |
| `TRN-UAT-001` | Login | transport provider authentication and logout | P1 |
| `TRN-UAT-002` | Job list / workspace | scheduled jobs only; emergency remains separate | P1 |
| `TRN-UAT-003` | Job Operations | lifecycle/readiness loads; patient privacy boundary preserved | P0 |
| `TRN-UAT-004` | Crew / Unit readiness | assigned resources and readiness | P1 |
| `TRN-UAT-007` | Route Revision | reason + ETA update and idempotency behavior | P1 |
| `TRN-UAT-008` | Tracking | telemetry/tracking state without unauthorized exposure | P1 |
| `TRN-UAT-016` | Lifecycle skip attempt | server rejects illegal state skip | P0 |
| `TRN-UAT-018` | Air transport | air-specific provider/unit/equipment constraints | P1 |
| `TRN-UAT-019` | Emergency Ambulance regression | remains a separate state machine/workflow | P0 |

## Conditional policy decisions — do not assume PASS

These 10 selected cases have policy-limited subflows. Unblocked portions
may run against isolated synthetic data; full-case PASS must not be claimed
until the stated policy dependency has an approved acceptance rule.
- `ADM-UAT-016`: DEC-04: authoritative real-PSP refund reconciliation not approved; synthetic-only checks permitted.
- `PAT-UAT-011`: DEC-01: dependent questionnaire scope not approved; SELF-only behavior can be independently verified.
- `DOC-UAT-005`: DEC-05: cross-facility provenance/sharing policy not approved; same-facility relationship tests can proceed.
- `DOC-UAT-006`: DEC-05: cross-facility provenance/sharing policy not approved; same-facility chart tests can proceed.
- `DOC-UAT-009`: DEC-05: cross-facility prescription provenance not approved; synthetic same-facility checks can proceed.
- `DOC-UAT-010`: DEC-05: cross-facility order provenance not approved; synthetic same-facility checks can proceed.
- `PRV-UAT-004`: DEC-05: cross-facility provider clinical snapshot scope not approved; same-facility checks can proceed.
- `TRN-UAT-003`: DEC-03: unit/crew overlap and emergency-preemption rules not approved; lifecycle and privacy checks can proceed.
- `TRN-UAT-004`: DEC-03: unit/crew overlap and turnaround rules not approved; readiness checks can proceed.
- `TRN-UAT-018`: DEC-03: air-unit/crew overlap/turnaround rules not approved; air-specific equipment checks can proceed.

## 38 remaining historical cases are retained, not omitted

All 38 cases below remain in the original 90-case historical UAT ledger; they
are deferred from this risk-prioritized 52-case revalidation gate.
- **Environment (2):** `UAT-0005`, `UAT-0006`
- **Admin (10):** `ADM-UAT-002`, `ADM-UAT-006`, `ADM-UAT-009`, `ADM-UAT-013`, `ADM-UAT-015`, `ADM-UAT-017`, `ADM-UAT-018`, `ADM-UAT-019`, `ADM-UAT-021`, `ADM-UAT-022`
- **Patient (6):** `PAT-UAT-005`, `PAT-UAT-006`, `PAT-UAT-008`, `PAT-UAT-012`, `PAT-UAT-013`, `PAT-UAT-017`
- **Doctor (4):** `DOC-UAT-002`, `DOC-UAT-003`, `DOC-UAT-007`, `DOC-UAT-011`
- **Provider (6):** `PRV-UAT-002`, `PRV-UAT-003`, `PRV-UAT-007`, `PRV-UAT-009`, `PRV-UAT-010`, `PRV-UAT-011`
- **Transport (10):** `TRN-UAT-005`, `TRN-UAT-006`, `TRN-UAT-009`, `TRN-UAT-010`, `TRN-UAT-011`, `TRN-UAT-012`, `TRN-UAT-013`, `TRN-UAT-014`, `TRN-UAT-015`, `TRN-UAT-017`

## Required evidence before any new PASS

For every selected case record: verified served API/client 40-character SHA,
isolated synthetic fixture ownership, authenticated actor and role, consent,
timestamped start/end, expected and observed HTTP/UI/audit behavior, redacted
request identifiers, screenshots/logs, cleanup, independent reviewer and
defect and retest references where applicable. Fail closed if missing.
Do not run live PSP payments/refunds, irreversible clinical deletion,
unapproved cross-facility access or transport emergency preemption.

Execution sequencing: isolate and attest new candidate first; run four
infrastructure/identity checks, then Admin 12, Patient 13, Doctor 8,
Other Provider 6, Transport 9 using independent synthetic fixtures and
resource-limited workers. Block any policy-dependent subflow and separately
finish the 38 negative acceptance cases and other page-level regressions.

The versioned JSON and source-only contract validator check exact source
criteria, all 52 selected IDs, all 38 deferred historical IDs, separate
negative security inventory and that no fabricated candidate PASS exists.
Source contract tests do not execute the clinical or visual UAT.
Main, desarrollo, original V3/V4 services and recovery tag remain unchanged.
