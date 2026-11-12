# CarePoint V4 — SEC-02 dependent context rotation and revocation

**Date:** 2026-11-12
**Branch:** `fix/v4-dependent-refresh-context-20261112`
**Base:** `03682eb` (unreleased SEC-01 development candidate)
**Gate:** SOURCE_BEHAVIOR_PASS — release/UAT NOT_RUN

## Source finding and fix

Prior `PersistentAuthService.refresh` revoked one authentication-session ID
and created a new ID without migrating the `PatientContextSession` row
keyed to the old ID. A Flutter request retried after 401 could then see
the default SELF context while the user was still viewing dependent D.

Inside the existing refresh transaction, the new implementation looks up
the old session's patient context. If DEPENDENT, it verifies session
ownership, expiration, relation ownership, patient binding, effective
verified authority and patient existence using the shared
`authorityIsEffective` function. A valid selection is **created for the
new session ID in the same transaction**, retaining the actual dependent,
relation, original selectedAt and expiry. Invalid/revoked/mismatched/
expired dependent selections fail closed with an explicit 403 exception
and rollback the rotation. Ordinary SELF/no-selection patient sessions
and non-patient authentication are unaffected.

Three authority invalidation pathways (guardian edits authority, guardian
revocation, administrative rejection) now leave
`mode=DEPENDENT_REVOKED` on the existing session contexts instead of
deleting them. `PatientContextService.current` explicitly rejects
stale/revoked/invalid DEPENDENT contexts; it never converts one into
SELF without an explicit SELF switch. The existing `switch` branch may
still explicitly overwrite the sentinel with SELF for the authorized
guardian. An expired SELF selection retains its existing audited reset
behavior.

## Verified synthetic source tests

- New RED-first extracted-service suite, baseline: **2/11 PASS, 9/11
  FAIL** before the correction (relevant failures included lost
  dependent context and silent SELF).
- After correction and additional rollback/revocation cases: **13/13
  PASS**. Tests include D re-binding, strict authority matching,
  revoked and expired relations, foreign owner, missing patient,
  explicit revocation tombstone, clean SELF/non-patient behavior,
  concurrent refresh replay protection, transaction abort if context
  creation fails, and no implicit SELF reset.
- Combined contract suite including SEC-01, ADM-01/02, SEC-05 and
  transport disposal: **179/179 PASS**.
- Independent Admin/Patient/API source regression suite: **105/105
  PASS** on the same source revision, before this receipt.
- Four legacy dependent/observation UI source scripts exited 0;
  `v4-patient-dependents-submission-smoke` explicitly reported
  49 source checks. Two changed TypeScript files transpile with
  **zero parser diagnostics**; Git whitespace check: PASS.

These **284/284 source-only tests** are not 284 authenticated cases.
No PostgreSQL transaction, Nest 22 runtime, refresh HTTP, Flutter
retry, browser/mobile widget, real credentials, dependent PHI or
clinical UAT has been executed. The existing 38 negative-regression
specification cases remain unexecuted. A live race between an
authority revocation and session rotation requires isolated
serializability/concurrency testing before production acceptance.

## Next gate

Use an exact-SHA, disposable Node 22/PostgreSQL runtime and synthetic
Guardian A, Dependent D, and second account B. Test the 401-triggered
read/write retry under valid D, expired/revoked D, authority review,
parallel refreshes and explicit SELF switch. Capture response bodies
and ledger evidence without authentication headers or patient data.
Do not promote this source gate to `PRIMARY_READY` or clinical PASS.

No .env/credential files were used or included. No deployments, V3,
protected Git branches, real databases, ports or other services changed.
