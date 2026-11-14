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

No .env files, external payment credentials or live patient data may be passed. The job uses only a public, disposable synthetic database fixture credential (not a live secret); no production password, payment credential or private secret is stored in Git or any report. Use locked dependencies and the repository's migrations only against the fresh disposable database.

## Verified checks on this branch

- **16/16** source guard acceptance/denial tests PASS, covering missing markers, real-host addresses, wrong DB/port/role/schema and malformed connections.
- **567/567** mandatory Node 22 source regression tests PASS, **41** files, no skips and no clinical UAT inferred. VPS log: `/opt/carepoint-v4/validation/v4-d1-isolated-postgres-workflow-source41-20261114.log`.
- **30/30** combined guard and workflow contract tests PASS: 16 DB target guard checks and 14 manual-only runner/workflow mutation checks. VPS log: `/opt/carepoint-v4/validation/v4-d1-isolated-workflow-and-guard-20261114.log`.
- The new workflow passed a real YAML parser check: seven mandatory steps, repo-scoped `cpv4-finance-isolated` runner, one PostgreSQL 16 service, no automatic trigger.
- Syntax verification for all two imported test and guard modules PASS.
- No active V3/V4 deployment, mainline modification, .env, or production money operation was performed.

## Exact operational blocker

A fresh PostgreSQL 16 container and private internal network were created with bounded resources and **zero published host ports**. The remote-execution security control blocked the attempted Prisma migration, so no real-DB test was executed. Both ephemeral resources were then stopped and removed, with absence confirmed.

**Do not work around the blocked remote-execution control.** A future integration run requires the user's already-authorized isolated CI execution environment or an approved privileged test workflow. The resulting PostgreSQL test logs, source SHA, database identity attestation and test execution evidence must be reviewed before any PG negative scenario can be marked PASS.

## Explicit manual Forgejo execution path (prepared, NOT_RUN)

The dedicated, **manual-only** workflow is `.github/workflows/v4-d1-isolated-postgres.yml`, named **V4 D1 Isolated PostgreSQL Acceptance**. It has **only** `workflow_dispatch`, with no `push` or `pull_request` event and no production deployment. A read-only database inspection identified a live repository-scoped runner, `cpv4-finance-isolated-r2` (runner ID 12, repo ID 39), advertising label `cpv4-finance-isolated`. The corresponding systemd service advertises rootless Podman; the job's actual host/socket/network separation still needs **runtime proof**.

When an authorized Forgejo user manually dispatches the workflow on this exact branch/commit, the job must: verify SHA and repository identity, reject host Docker socket and any .env file, run 30 fail-closed workflow/DB guard tests, install locked dependencies, compile source, migrate **only the disposable job-owned database**, run the seven real PostgreSQL tests, and verify the tracked lockfile is unchanged.

The workflow is **not** evidence of database tests having run. Verify the exact workflow run ID, runner, source SHA, migration log, seven actual database subtest outcomes, resource boundaries and isolation evidence before marking the PostgreSQL gate PASS.

## Release decision

The separate A1+B1+C1+D1+Patient Home integrated branch remains a **source-validated, nondeployed candidate**. Its official Forgejo CI has not yet been confirmed against `68132aa48dd02c87d85a428830ae5415910431ef`. The 52-case authenticated clinical UAT still has zero confirmed passes; `PRIMARY_READY=false`.

The purpose of this branch is to make the future database integration repeatable and guarded, **not** to weaken D1 or enable D2. D2 still requires a verified PSP contract and D1 as its fallback.
