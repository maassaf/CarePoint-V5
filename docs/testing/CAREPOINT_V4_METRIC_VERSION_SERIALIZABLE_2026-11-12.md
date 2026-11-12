# CarePoint-V4 — clinical observation draft version allocation concurrency

**Date:** 2026-11-12. **Scope:** ADM-02 `ObservationService.createMetricVersion`.
**Change status:** validated on isolated synthetic fixtures, not on deployed
candidate, not the 38-case negative UAT, not the 52-case clinical live UAT,
not `PRIMARY_READY`.

## Defect reproduced

Two concurrent draft creation calls could both read the same maximum version
and attempt to create the same `(observationTypeId, version)`. The compound
Prisma uniqueness constraint rejected one request, with no bounded retry.
The original implementation performed the parent status lookup, permitted
unit validation, latest-version read and insert outside a single transaction.
A deterministic concurrent actual-method test started **RED with 10/12
failing checks** (including forced duplicate version requests and transient
serialization conflicts). The fixture is synthetic; no production clinical
incident is inferred.

## Narrow fix

The method now performs all relevant reads and the draft insertion inside a
single `Serializable` Prisma interactive transaction. At most two retries
re-read current state after a `P2034` serialization conflict or a `P2002`
collision specifically targeting the composite `(observationTypeId, version)`
key. Other uniqueness errors are **not** silently retried; exhausting the
three attempts raises an explicit conflict. Metric active status, unit
existence/activity, canonical inclusion, common dimensions, canonical range,
precision and draft status checks remain mandatory. No clinical records are
deleted by the production change.

## Reproducible test evidence

- Actual TypeScript method transpiled in synthetic isolation: **12/12 focused
  PASS** after correcting the defect, including simultaneous inserts,
  deterministic `P2034` retry/exhaustion, unrelated `P2002` preservation,
  invalid units/metric, numeric precision and five unsafe source mutations.
- Full mandatory source/synthetic suite: **411/411 PASS across 29 files**,
  with zero skipped cases. This is source/mocked evidence, not authenticated
  HTTP or clinical UAT.
- New rootless PostgreSQL 16 instance with a random loopback port, **0.5 CPU,
  512 MiB and 100 process caps**: all **132 Prisma migrations** applied;
  **5/5 real PostgreSQL synthetic scenarios PASS**, including two forced
  concurrent write interleavings that commit unique draft versions, a
  sequential version test, and missing/inactive prerequisite denial.
- The test file requires a precise synthetic-only environment opt-in and
  either a disposable localhost profile or a protected isolated CI profile.
  It is a required Forgejo `rich-data-runtime` step **after** the existing
  dimension integrity probe and **before** rich synthetic data reset. Existing
  CI source-contract tests now reject missing, skipped, duplicated, bypassed,
  reordered and wrong-opt-in versions of this PostgreSQL gate.
- The temporary PostgreSQL instance contained **zero `V4MV_METRIC_` records
  and zero `V4MV_UNIT_` units** after the test, and was stopped and removed.
- A bounded Node 22 `tsc --noEmit` against the modified API exited **0**
  without diagnostic output.

## Release restrictions

This change exists only on the independent feature branch until a subsequent
exact-SHA CI run validates its integration. Forgejo run 1215 validates the
earlier candidate `47bd9d231a1b0504dd64c4caa6041d2c756b270d` and must
**not** be cited as a PASS of this new feature. `main`, `desarrollo`, the
`candidate-12112026` recovery tag, deployed V3/V4 and other VPS services
must remain unchanged. No `.env` or real patient/payment data is included.
