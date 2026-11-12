# CarePoint V4 ADM-02 — concurrent unit deactivation vs version activation

**Date:** 2026-11-12 (Asia/Beirut). **Scope:** synthetic test and an isolated
feature branch only. **Release/UAT state:** NOT_ESTABLISHED.

## Defect and narrow correction

`ObservationService.activateMetricVersion` already validates active
measurement units and changes the observation version inside a PostgreSQL
`Serializable` transaction. `setUnitActive` previously queried active
versions and then updated the unit in independent Prisma operations. A
concurrent activation/deactivation could observe the old state in each path.

`setUnitActive` now reads the unit, checks all active version references and
updates the unit inside one `Serializable` interactive Prisma transaction.
It rejects invalid boolean arguments before opening a transaction, preserves
404 and the original conflict message for an actively referenced unit, and
rechecks on at most two transient `P2034` serialization retries. Exhausted
conflicts return an explicit 409, never a false-success response. The
activation method and the clinical version audit code are unchanged.

## Reproducible evidence (not live UAT)

- A new isolated worktree and feature branch were based on source commit
  `590622eb4d45a58e2a0d83591634852f0317cfa9`, without modifying the
  protected main, candidate branch, or `candidate-12112026` tag.
- RED: the six new serializability source/mutation checks all failed against
  the uncorrected method; GREEN after the narrow transaction change.
- Focused real-method TypeScript transpilation + deterministic mock scenarios:
  13/13 PASS (including required CI wiring). These use mocks, not an HTTP API.
- A disposable rootless PostgreSQL 16 container with 0.5 CPU, 512 MiB RAM,
  isolated random loopback port and 132 applied migrations executed 12/12
  cases: sequential activate/deactivate and simultaneous races, final
  database invariant, and synthetic fixture cleanup. The production method
  bodies were transpiled without behavioral rewriting, and genuine Prisma
  interactive transactions ran against the isolated DB. Audit writes were
  stubbed only in the synthetic harness. **No live clinical UAT is implied.**
- Mandatory 26-file source/synthetic suite: **366/366 PASS**, zero skipped.
  The preexisting PostgreSQL CI contract was extended, not bypassed, to
  require the new real-DB step before any rich-data reset. Negative mutations
  also prove omission, duplication, bypass and missing opt-in are rejected.
- The new PostgreSQL script fails closed unless it sees an explicit
  synthetic-only marker and an exact, disposable DB host/name/user profile.
  `.env` files, real patient records and production PSP credentials are not
  used or added to the deliverable.

## Outstanding release verification

The initial full TypeScript API typecheck was terminated by its 140-second
CPU/memory-constrained timeout during concurrent CI traffic; this was not a
compiler failure. Its bounded rerun completed with **exit code 0**, no
TypeScript diagnostics, 1-CPU quota, 2.25-GiB hard memory and a 290-second
wall-clock cap. The versioned source, synthetic PostgreSQL and TypeScript
checks have passed. An exact-commit Forgejo Actions run containing the new
PostgreSQL gate is still needed.
The preexisting 38 negative acceptance specifications and 52 live UAT cases
must not be marked PASS from this targeted synthetic probe. Protected V3,
V4 deployments and production data have not been modified.

The disposable PostgreSQL container was stopped and removed after the
12-case proof and explicit verification of zero remaining synthetic units
and metric definitions. Existing V3 and V4 API health returned HTTP 200
after cleanup. No shared service was stopped or restarted.
