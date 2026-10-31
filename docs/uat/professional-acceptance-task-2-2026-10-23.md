# CarePoint V4 — Professional acceptance, Task 2 execution evidence

Date: 2026-10-23. Scope: private Forgejo feature branch
`feature/v4-professional-acceptance`, based on `v4/development` commit
`21075b86ae9660edbe1a8076fb8513d8ade62103`.

## Recovery and isolation

- The three annotated recovery tags and their peeled source SHAs are in
  `professional-acceptance-baseline-2026-10-23.md`. Tag protection has not yet
  been independently verified in Forgejo and remains a separate release gate.
- All edits occur in the isolated worktree
  `/opt/carepoint-v4/worktrees/professional-acceptance`.
- No changes, migrations or deployment occurred in protected `main`, V3, or
  the currently deployed V4 release.

## Implemented (additive, not yet deployed)

- `Appointment.professionalDecisionStatus` is nullable and has **no default**;
  existing records preserve `NULL` instead of inventing consent.
- Standard and contextual patient booking each write an explicit `PENDING`.
- One immutable terminal provider decision per appointment, with globally
  unique idempotency key and a separate actor/decision audit event.
- One compensating job per exact decision/source pair, with statuses and retry
  fields; a short explicit PostgreSQL unique-index name avoids truncation.
- Migration has no destructive change, data backfill, or update of historical
  appointments.

## Observed test evidence

1. RED: migration contract initially failed 5/5 with fields/tables absent; the
   additional standard/contextual booking tests failed before the booking
   changes. GREEN: the revised contract passed **7/7**.
2. `prisma validate --schema /workspace/prisma` in a network-disabled,
   read-only Node 22 container: **valid schema**.
3. Fresh PostgreSQL 16 instances inside an isolated Docker network, with no
   published ports or host storage, each tested using a synthetic legacy
   appointment. First migration passed; the second, updated migration passed
   without index-name truncation warnings.
4. PostgreSQL assertions (transaction rolled back after all checks): existing
   appointment stays `NULL`; new row supports `PENDING`; accepted/declined
   terminal event constraints, per-appointment and idempotency uniqueness,
   immutable-event trigger, two independent card/insurance jobs, duplicate
   compensation rejection and negative-amount rejection all passed.
5. `node --test` against migration, baseline finance, telehealth financial
   clearance, telehealth join contract and provider dashboard: **34/34 PASS**
   on the first implementation pass and **34/34 PASS** again after the
   index-name change (0 skipped, 0 failed).

## Outstanding gates — do not mark production ready

- Verify complete migration chain against a full V4 synthetic test database,
  not just a minimal pre-migration appointment table.
- Run Prisma Client generate/typecheck and full API integration in a matching
  build environment. Host Node 18 lacks dependencies and Flutter is absent;
  the isolated Node 22 runner covers dependency-free contracts only.
- Complete Task 1 fixture integration and Task 3 onward (provider-authorized
  atomic decisions, API/finance/start gates, compensation worker, Flutter,
  visual UAT, CI and controlled rollout). Current changes do **not** implement
  care-start enforcement and must not be deployed or enabled yet.
- Confirm protected-tag rules at Forgejo before release.

## Controlled release rule

Only after full CI and UAT: scoped V4 backup; reviewed PR; V4-only additive
migration; compatible API/UI images; feature flag initially disabled;
controlled V4 activation with reversible image/flag rollout. Never touch V3,
force-update `main`, or make a destructive database rollback.
