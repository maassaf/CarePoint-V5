# CarePoint V4 — Draft observation activation revalidation design

Date: 2026-11-08. Baseline candidate: `51e14cd4b20091da6db5c1280fb4e6ed163e8eb3`.

## Confirmed sequential defect

Draft creation validates that the canonical and allowed measurement units are currently active. Unit deactivation protects only units referenced by an already ACTIVE observation-type version. A DRAFT can therefore become stale while it awaits publication. `activateMetricVersion` currently checks DRAFT status then retires the former ACTIVE version, publishes the DRAFT and audits success without checking that its units remain active. The catalog publishes stored unit codes from the newly active version, and observation recording allows those codes.

## Contract and minimal fix

- Keep the existing Serializable activation transaction, authorization, version lookup, missing-version error and ACTIVE idempotency.
- For a DRAFT target only, reject publication if its parent observation type is missing/inactive, persisted canonical or allowed unit data is malformed/inconsistent, any referenced unit is missing/inactive, or reference unit dimensions have diverged.
- Validate persisted allowed codes as a nonempty bounded array of valid normalized unit-code strings, include canonical, and reject duplicates or malformed entries only where they violate creation-time invariants. Preserve the draft schema and storage shape; no migration.
- Perform eligibility validation through the transaction client **before** any predecessor retirement, target activation or success audit. A failed activation must leave existing ACTIVE version intact and the DRAFT untouched.
- Use an explicit conflict response identifying that the draft must be corrected before activation; do not silently drop inactive units or rewrite historical versions.
- Preserve Admin UI workflow, `createMetricVersion`, `setUnitActive`, observation ingestion and conversion logic as-is in this sequential fix.

## Alternatives considered

Disallow deactivation of units used by any draft: would make draft publication implicitly freeze unit status and could impede normal draft cleanup. Retain inactive allowed units and filter them on read: masks an invalid published clinical configuration and does not protect all consumers. Make activation silently reactivate units: would violate the administrator's explicit deactivation. Chosen approach verifies present prerequisites at the point of publication.

## Verification boundaries

Use a new dependency-free Node 18 regression that executes the real bounded activation method with transaction/Prisma/audit spies. First require RED on unchanged method for inactive canonical or allowed unit; then GREEN. Cover active publication, parent inactivity, malformed JSON, missing units, status transitions, audit ordering and ACTIVE idempotency; avoid broad tests that touch protected paths.

This closes the **sequential stale-draft** case only. `setUnitActive` currently performs separate read/check/write outside this transaction. A racing deactivation may require a coordinated locking/transaction strategy, and actual PostgreSQL concurrency testing; no source-only or mocked test can certify race safety. Node22/Dart/Flutter/authenticated UI and DB-backed UAT remain NOT_RUN.
