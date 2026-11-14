# CarePoint V4 — D1 real PostgreSQL refund reservation rehearsal

**Date:** 2026-11-14.
**Branch:** `test/v4-d1-postgres-concurrency-20261114`.
**Base:** `68132aa48dd02c87d85a428830ae5415910431ef`, the separate published A1+B1+C1+D1+Patient Home integrated code candidate.
**Release gate:** **BLOCKED / NOT_RUN** for actual PostgreSQL. Do not promote any financial negative test, clinical UAT item, or `PRIMARY_READY`.

## Purpose

Demonstrate that D1 captured-payment refunds cannot exceed capacity under **real** PostgreSQL transaction isolation. This is different from the 537 source-only tests on the integrated candidate and from the synthetic in-memory refund-capacity tests.

The rehearsal uses the historic PostgreSQL integration fixture on commit `3fbe2c36`, adapted to the **approved D1** policy: a refund idempotency key is never reopened automatically, even after definitive `FAILED`. A future, separately authorized new refund command may reserve released capacity with a **different** key.

Seven real-DB fixture cases are prepared in `services/api/test/refund-reservation.postgres.integration.mjs`:

1. Operator and professional-decline competing 8,000 minor-unit refunds cannot both reserve one 10,000 capture.
2. An identical key is returned without reopening or repeating the PSP command; changed amounts are rejected.
3. A `FAILED` key remains `FAILED`, even after another issuer reserves its former capacity.
4. An idempotency key cannot change its reason or captured payment source.
5. Four simultaneous 4,000 minor-unit requests must result in exactly two 4,000 reservations; no over-allocation.
6. A `PENDING` response remains reserved after an unknown PSP outcome and cannot be reclaimed by another issuer.
7. `PENDING` and `SUCCEEDED` amounts share the captured-payment ceiling.

The tests create only synthetic users, providers, patients, appointments, invoices and payment intents. They must **not** connect to any real payment gateway or reuse V3/V4 databases.

## Mandatory fail-closed isolation

`services/api/test/professional-decision-disposable-db.guard.mjs` now rejects the run unless **all** conditions hold:

- `CI=true`, `D1_POSTGRES_ISOLATED_ONLY=true`, `PROFACC_SYNTHETIC_DB_DISPOSABLE=profacc_synthetic`.
- A `postgresql:` or `postgres:` URL on host **`postgres`**, exact port **5432**, database **`profacc_synthetic`**, user **`profacc`** and optional `public` schema.
- Not `localhost`, not the Contabo IP, not an existing test/production database and not a non-PostgreSQL URL.

These environment markers **do not prove** isolation by themselves. Before running migrations, the authorized isolated CI runner must independently attest a fresh job-owned **internal Docker/Podman network**, a fresh PostgreSQL 16 service, no exposed host ports, no host/shared database mount, no reused service volumes, a resource-limited worker, and a source SHA bound to the checked-out branch.

No .env files, external payment credentials or live patient data may be passed. Only disposable CI credentials may be injected by the isolated runner at execution time; do not store them in Git or reports. Use locked dependencies and the repository's migrations only against the fresh disposable database.

## Verified checks on this branch

- **16/16** source guard acceptance/denial tests PASS, covering missing markers, real-host addresses, wrong DB/port/role/schema and malformed connections.
- **553/553** mandatory Node 22 source regression tests PASS, **40** files, no skips and no clinical UAT inferred. VPS log: `/opt/carepoint-v4/validation/v4-d1-pg-preflight-source40-20261114.log`.
- Syntax verification for all two imported test and guard modules PASS.
- No active V3/V4 deployment, mainline modification, .env, or production money operation was performed.

## Exact operational blocker

A fresh PostgreSQL 16 container and private internal network were created with bounded resources and **zero published host ports**. The remote-execution security control blocked the attempted Prisma migration, so no real-DB test was executed. Both ephemeral resources were then stopped and removed, with absence confirmed.

**Do not work around the blocked remote-execution control.** A future integration run requires the user's already-authorized isolated CI execution environment or an approved privileged test workflow. The resulting PostgreSQL test logs, source SHA, database identity attestation and test execution evidence must be reviewed before any PG negative scenario can be marked PASS.

## Release decision

The separate A1+B1+C1+D1+Patient Home integrated branch remains a **source-validated, nondeployed candidate**. Its official Forgejo CI has not yet been confirmed against `68132aa48dd02c87d85a428830ae5415910431ef`. The 52-case authenticated clinical UAT still has zero confirmed passes; `PRIMARY_READY=false`.

The purpose of this branch is to make the future database integration repeatable and guarded, **not** to weaken D1 or enable D2. D2 still requires a verified PSP contract and D1 as its fallback.
