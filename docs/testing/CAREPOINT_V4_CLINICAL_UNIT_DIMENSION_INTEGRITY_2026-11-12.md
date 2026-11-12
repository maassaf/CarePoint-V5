# CarePoint-V4: measurement unit dimension integrity

**Date:** 2026-11-12. **Scope:** ADM-02 clinical catalog integrity. **Status:**
isolated implementation and synthetic proof; not exact-commit Forgejo CI, not
clinical UAT, not PRIMARY_READY.

## Reproduced defect

Prior to this change, `ObservationService.updateUnit` refused a dimension
change only if the unit already had a `UnitConversion` record. It did not
check `ObservationTypeVersion.canonicalUnitCode` or its JSON list
`allowedUnitCodes`, which remain clinical configuration contracts even for
DRAFT or RETIRED versions. A unit dimension could consequently be changed
while an observation version still referred to the original dimension,
without running the activation eligibility checks. A mixed `dimension` and
`labels` request could write the misleading label alongside that change.

The isolated real-method test began RED: **7/10 assertions failed** under
the original implementation, including canonical/allowed version references
and the absence of a serializable mutation scope. This is reproduced
behavior in a deterministic synthetic fixture, not an observed live-patient
incident.

## Conservative fix

`updateUnit` now performs the unit lookup, existing conversion check,
version reference scan and final metadata update inside a single Prisma
`Serializable` transaction. A reference in **any version status** blocks
changes to `dimension`, including when the unit code occurs only in the JSON
allowed list. The original label-only metadata operation stays available,
and unreferenced units can still change dimension. Invalid `active` fields
continue to be rejected before any lookup or write.

Concurrent serializable conflicts (`P2034`) are rechecked with at most two
retries, then reported as a conflict, never as success. The separate
version-activation routine also uses `Serializable` transactions and
revalidates unit dimensions. This narrow correction does not change any
patient measurement, observation encryption or clinical audit record.

## Verified synthetic evidence

- Actual TypeScript method transpiled and executed under deterministic Prisma
  stubs: **10/10 focused checks PASS** after the fix (including three
  unsafe-source mutation scenarios).
- A fresh rootless PostgreSQL 16 test container with 0.5 CPU, 512 MiB and a
  random loopback port: **132/132 Prisma migrations** applied.
- Genuine Prisma interactive transactions against that disposable database:
  **9/9 cases PASS**, covering ACTIVE canonical references, DRAFT/RETIRED
  allowed references, allowed label changes, unreferenced dimension change,
  conversion conflict, and four concurrent activation scenarios.
- The synthetic `V4UD_` fixtures were verified absent at test completion.
- The new PostgreSQL CLI has explicit DB name/user/host and opt-in guards,
  requires separate `CI=true` and synthetic reset consent in Forgejo CI,
  and is placed **after** the existing serialized clinical-unit test and
  **before** synthetic fixture reset. Source-contract tests reject omission,
  disabling, `continue-on-error`, missing opt-in, altered command and
  duplication of the gate.

These are non-HTTP synthetic tests. They do not count as the 38-case
negative acceptance suite or 52-case authenticated live UAT. The previous
release policy decisions are unchanged.

## Remaining before release

The exact new commit still needs protected-branch CI, including a real
PostgreSQL run of this new gate. Authenticated clinical master HTTP UAT
remains a separate verification obligation. Do not mark clinical release
APPROVED or PRIMARY_READY from these targeted findings. All existing V3/V4 workloads remain untouched.

## Completion of this isolated validation cycle

- Bounded Node 22 API TypeScript `tsc --noEmit`: **PASS, exit code 0**.
- Mandatory source/synthetic regression suite expanded to 27 files:
  **382/382 PASS, no skipped cases**. Its first attempt detected three
  outdated mutation fixture locations after the method move; those tests
  were correctly redirected at the actual dedicated status method and all
  negative mutations remain mandatory (not disabled or deleted).
- The disposable PostgreSQL database was stopped and removed after explicit
  verification that no `V4UD_` unit or metric fixtures remained. Existing
  V3/V4 API health returned HTTP 200 after cleanup.
- The change remains on an **isolated feature branch** and has not been
  deployed, merged into protected main/desarrollo or approved for clinical
  release. The existing exact-commit Forgejo Actions CI n.º 1214 tests a
  different earlier candidate commit, not the isolated dimension correction.


## Follow-up: conversion creation vs concurrent dimension edits

The original `createConversion` validated its units and persisted the
conversion outside a common transaction. A deterministic race test that
changes one unit's dimension between reads and create failed **6/8** focused
checks in the pre-fix implementation (RED). The new narrow implementation
reads both units, allocates the next conversion version and persists the
conversion inside a `Serializable` transaction with bounded `P2034` retry.
A conflict re-reads current dimensions instead of accepting stale values.

The focused real-method TypeScript test is **8/8 PASS**, including a
synchronized simulated concurrent metadata edit. A new disposable PostgreSQL
16 instance with all **132 migrations** exercised **10/10 real-DB scenarios**,
including a controlled interleaving that holds the conversion insert while
a different serializable transaction commits a dimension change. The
conversion then rechecks and is rejected; no mismatched conversion remains.
All synthetic `V4UD_` units, versions and conversion references were checked
absent before stopping and removing that disposable database. Existing
services remained untouched and V3/V4 API health continued to return 200.

The mandatory source/synthetic suite now contains **28 files with 390/390
PASS, no skipped tests**. This source/mocked count and the 10 synthetic
PostgreSQL cases are distinct from clinical or authenticated HTTP UAT.
The existing CI `rich-data-runtime` dimension-integrity step invokes the
extended real PostgreSQL script with an exact synthetic DB opt-in before
its rich data reset; a new separate CI step is not substituted for it.
