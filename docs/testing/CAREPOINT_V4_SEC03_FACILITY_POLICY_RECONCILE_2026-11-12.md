# CarePoint V4 — SEC-03 facility policy source-stage reconciliation

**Date:** 2026-11-12
**Branch:** `candidate/v4-facility-policy-source-20261112`
**Base:** `cd262e3` (unreleased cumulative candidate)
**Source commit reconciled:** `e911157` (pure single-facility
doctor authorization/transfer decision contracts).

## Accepted limited scope

Added the pure `doctor-facility-policy.ts` source interface, exports
and fourteen executable policy-contract tests, cherry-picked with no
conflicts from the prior isolated audit branch. The policy correctly
fails closed for missing/inactive/mismatched facility owners and
requires an authorized transfer actor plus reconciled future
appointments before a single-facility doctor transfer.

**This policy is deliberately not wired to clinical endpoints.**
No `decideDoctorFacilityBoundary` calls were found in the API.
An allowed result is a prerequisite, NOT a grant of clinical access.
An authoritative facility-ownership schema/migration, provider and
clinical-resource owner binding, RBAC, consent, patient relationship
and cross-facility negative HTTP tests remain prerequisites.

## Current limited evidence

- Facility decision contract suite: **14/14 PASS** on Node 18 source
  loader (not a compiled TypeScript/production API test).
- All combined earlier safety/source checks + facility policy:
  **193/193 PASS**.
- Admin/Patient/API source regression suite is independent and
  unchanged; recheck it before combining counts in final ledger.
- No schema migration, Node22 build, Flutter runtime, service startup,
  source-to-DB provenance check, 52-case live UAT or human clinical
  acceptance occurred.

**SEC-03 status remains OPEN** despite passing policy prerequisites.
Do not install facility schema, backfill shared data or turn on global
enforcement without a verified isolated PostgreSQL target and
migration rollback evidence.

No V3, protected Git branches, deployed services or databases
modified; no secrets or .env files accessed or included.
