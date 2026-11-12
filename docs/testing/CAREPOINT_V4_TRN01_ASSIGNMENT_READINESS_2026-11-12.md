# CarePoint V4 — TRN-01 authoritative transport assignment readiness

**Date:** 2026-11-12
**Branch:** `fix/v4-transport-assignment-readiness-20261112`
**Base:** `b07d45b` (unreleased cumulative source candidate)
**Status:** BOUNDED_SOURCE_PASS; runtime/transport UAT NOT_RUN.

## Risk and narrowly scoped fix

The provider's preassignment discovery and operations dispatcher both
reach `MedicalTransportService.assignProvider()`. Previously its
serializable transaction rechecked only the request status, mode and
current assignee, not the changing provider/category/user/credential
readiness and actual fleet capabilities. A once-eligible provider could
become suspended or lose necessary equipment before final assignment
and still win the compare-and-set.

Before the updateMany assignment transition, the same transaction now
calls `assertAssignableCapacity(tx, current, provider)`. It reloads
the provider with trusted user status, current category and credentials,
requires active Other Provider and current category in the exact
transport family, validates required current credentials and finds at
least one currently active mode-matched transport unit meeting all
requested equipment and WHEELCHAIR/STRETCHER assistance capabilities.
Failures throw `ConflictException` before any request/event mutation.
The existing serializable transaction and status compare-and-set remain
unchanged.

The existing SEC-01 two-provider acceptance race fixture was updated
to execute the actual new helper and supply synthetic fresh provider
and fleet collaborators, not to bypass readiness. The original
winner/loser isolation proof remains green.

## Source test evidence

- RED on original source: **1/10 PASS**, 9/10 failures in negative
  readiness cases and missing transaction guard.
- GREEN on fixed source: **10/10 PASS** new focused tests, covering
  inactive user/provider/category, wrong family, expired/missing
  credential, absent/under-equipped unit and successful compatible
  assignment with once-only event/audit.
- SEC-01 raw privacy and two-provider acceptance race, updated for
  the new helper: **9/9 PASS**.
- Combined V4 source-only security/contract suite: **230/230 PASS**.
- Independent Admin/Patient/API source regression suite:
  **105/105 PASS**. **335/335 are source-only**, not clinical or
  operational UAT cases.
- Three additional transport source scripts: exit 0.
- Cached TypeScript transpile parser: **0 diagnostics**.
- Git whitespace check: PASS.

## Remaining TRN-01 work

This is **not a full transport-resource allocation guarantee**.
It checks that at least one compatible active unit exists, but does
not yet reserve a specific unit/crew member or prove that compatible
resources are free across overlapping bookings. There is no
authoritatively agreed booking-overlap duration/turnaround policy.
Emergency ambulance assignment and later resource changes also require
their own end-to-end and concurrency evidence.

Required release tests: supported Node 22/Nest/Prisma and disposable
PostgreSQL, authenticated same-mode competing providers, stale
unit/license/category changes, company fleet ownership,
crew credential and availability, overlapping appointments, dispatch
race, and a no-leak negative response. Do not promote before
isolation and security/operations acceptance. The 38 separate
negative regression cases and 52-case live UAT remain unexecuted.

No .env/credentials, live patients, V3, production DB, deployed apps,
ports or protected main/desarrollo branches were modified.
