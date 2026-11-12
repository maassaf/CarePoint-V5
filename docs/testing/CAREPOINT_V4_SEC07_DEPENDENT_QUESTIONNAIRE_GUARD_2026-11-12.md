# CarePoint V4 — SEC-07 dependent questionnaire fail-closed interim guard

**Checkpoint:** 2026-11-12
**Branch:** `fix/v4-questionnaire-dependent-guard-20261112`
**Base:** `cb004bc` (unreleased cumulative source candidate)
**Status:** SOURCE_ONLY_PASS; RUNTIME/CLINICAL_UAT_NOT_RUN.

## Risk and conservative interim behavior

The existing Patient questionnaire service selected
`patientProfile.userId == principal.accountId` regardless of the
patient/dependent session context. An account-holder (SELF) questionnaire
could therefore be updated while the Patient shell banner showed a
different dependent (DEPENDENT). This was a source-derived patient
attribution risk, NOT a demonstrated cross-account exploit.

To prevent this discrepancy without inventing dependent consent
semantics, the central `QuestionnaireService.requirePatient` now
requires PATIENT role and reads the effective session context from
`PatientContextService.current`. If the session is not SELF, it emits
a minimal audit denial and throws Forbidden before accessing the
account-holder profile or questionnaire records. It also rejects
mismatched SELF IDs. No dependent questionnaire submissions are
implemented or permitted by this conservative stage. The module
imports DependentsModule for its authoritative context service.

Patient mobile suppresses the questionnaire status card in DEPENDENT
mode and prevents launching the questionnaire page, displaying an
explanation in EN/ES/FR/AR. Its Profile questionnaire placement remains
unchanged in SELF mode. The existing PAT-107 questionnaire UI source
smoke was updated to recognize and mutation-test the new conditional
card, rather than falsely requiring the historical unconditional card
and one-line callback.

## Reproducible offline evidence

- New source-extracted `v4-questionnaire-dependent-self-only.test.mjs`:
  initial RED 2/9 PASS; after correction GREEN **9/9 PASS**.
- Combined V4 source security/contract suite: **239/239 PASS**.
- Independent Admin/Patient/API source regression suite:
  **105/105 PASS**. Total **344/344 source checks**, not clinical UAT.
- Four historical questionnaire source scripts: monitoring, trigger
  rules, Patient status and Doctor request all exited 0.
- The historical `v2-questionnaire-engine-smoke.mjs` could not start:
  it requires a missing compiled `services/api/dist` artifact.
  This is a toolchain/build blocker, not a passed/failed clinical check.
- Cached TypeScript syntax transpilation on two modified backend files:
  0 parser diagnostics. Git diff whitespace check: PASS.

## Explicit later decision and acceptance

Product/clinical/legal owners still need to decide whether guardian
questionnaire access for dependents will be supported and, if so,
the authority scope, consent, minor/adult rules, attribution and
versioning. This interim guard intentionally denies that functionality
rather than writing the wrong patient's record.

Validate this branch with exact SHA in isolated Node 22/Nest/Prisma
and disposable PostgreSQL, synthetic SELF and DEPENDENT sessions,
HTTP GET/POST negative tests and Flutter widget/UAT. Also regenerate
the Patient pubspec.lock due to the separately integrated SEC-06
widget test dependencies. The 38 source-specified negative cases and
52-case live UAT are still unexecuted.

No .env/secrets, V3, live data, deployed containers, ports, protected
branches or real patient profiles were changed.
