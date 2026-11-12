# CarePoint-V4 — observation type code immutability under concurrent version creation

**Date:** 2026-11-12. **Scope:** `ADM-02`, observation type masters, `updateMetric`
plus the shared parent-row lock in `createMetricVersion`.

**Release state:** isolated implementation tested with disposable synthetic data.
This is **not** authenticated HTTP UAT, the 38-case negative acceptance run,
the 52-case visual/functional UAT, or `PRIMARY_READY`.

## Reproduced defect and critical cross-check

The original `ObservationService.updateMetric` read version/observation counts
and performed a code rename outside one database transaction. A concurrent
first observation type version could be committed in between, allowing the
parent type code and combined labels to change after the first version existed.
A real-production-method TypeScript fixture began **RED: 8/13 checks failed**.

A first narrow fix moved the count and write into one Prisma `Serializable`
transaction with bounded retry. Although its **13/13 mocked checks passed**,
the actual PostgreSQL interleaving test **FAILED**: it still permitted an
incompatible rename after a concurrent child version insert. This failed
iteration was **not** published or claimed as complete.

The safe revision makes both `updateMetric` and `createMetricVersion` acquire
the same PostgreSQL parent-row lock via a **parameterized** Prisma tagged
`SELECT id FROM "ObservationType" WHERE id = ... FOR UPDATE` query, as the
first operation inside their `Serializable` transaction. This forces a clear
ordering with child inserts and prevents the observed parent/child race. The
same bounded `P2034` retry re-reads the current reference count after a
serialization conflict; after three attempts it returns a conflict, not a
false success. No new database schema/migrations or user-facing policy changes
were made. Unit activity/dimension, clinical draft validation and relevant
immutable metadata remain governed by their existing contracts.

## Validated behavior, separate evidence scopes

- The actual transpiled `updateMetric` method now passes its focused source
  and simulated concurrency checks, including valid pre-reference renames,
  labels-only changes to referenced types, existing-version/observation
  rejects, invalid `active` mixed payloads, missing type, serializable retries
  and fail-closed exhaustion. Source mutations reject removal of row locking,
  transaction scope or isolation.
- The actual transpiled `createMetricVersion` method retains its baseline
  positive and negative checks. Its synthetic runtime fixture and PostgreSQL
  controlled interleaving were updated to acquire the same parent lock and
  serialize concurrent draft allocations without losing a version.
- The final 30-file mandatory source/synthetic suite: **432/432 PASS**,
  with zero failures and zero skipped cases (source/mocked, **not** live UAT).
- Rootless PostgreSQL **16**, disposable local database, random loopback
  port, **0.5 CPU, 512 MiB, 100 PIDs**, with **132/132 Prisma migrations**.
  Actual TypeScript code using real Prisma PostgreSQL transactions:
  **5/5 metric-code race cases PASS** and **5/5 metric-version allocation
  cases PASS**. These are independent synthetic runtime cases, not HTTP UAT.
- All synthetic `V4MC_` and `V4MV_` observation types, units and dependent
  versions were checked absent, and the disposable PostgreSQL container was
  stopped and removed. Existing V3/V4 API health stayed HTTP 200.
- A new mandatory Forgejo `rich-data-runtime` PostgreSQL gate is placed
  after prior clinical dimension/version gates and before fixture reset;
  contract tests reject a missing, optional, bypassed, disabled, duplicated,
  altered or misordered gate. No `.env` or real patient data is included.

## Remaining release gates

The new exact commit needs its own Forgejo Actions run. The concurrent
row-lock code is **not** part of the already-in-progress run 1216 on
`403c309f55d35975d50b7b20fe4e77f29b414961`; do not attribute that run's
result to this code. No real authenticated clinical master HTTP acceptance
or browser UAT has been executed. The 38 negative cases remain an execution
matrix: **23 policy-independent**, **15 policy-dependent**, with no general
`PASS` transition without timestamped case evidence. Historical **52 live
UAT cases remain unapproved**, and release `PRIMARY_READY` is not established.
Protected `main`, `desarrollo`, recovery tag and V3/V4 deployments must remain
unchanged until all appropriate gates are approved.
