# CarePoint V4 — ADM-02 mandatory CI wiring (bounded source evidence)

- Date: 2026-11-12
- Worktree: `CarePoint-V4-adm02-ci-wiring-20261112`
- Branch: `fix/v4-adm02-ci-wiring-20261112`
- Base: `f61ce0e` (integration candidate, not live release)
- Scope: source-only V4 node-build CI wiring and its contract tests
- Status: SOURCE_CONTRACT_PASS; RUNTIME/UAT/RELEASE NOT_ACCEPTED

## Problem and correction

The existing `.ci/v4-adm02-unit-status-contract.mjs` CLI passed its
dependency-free source check, but the V4 `node-build` job did not invoke it.
The prior negative regression test also assumed a direct `npm ci` step after
its own specification gate and therefore required an ordering update.

Added one unconditional `Verify ADM-02 status-only unit updates` step
between the negative regression specification gate and `npm ci`.
Updated the existing specification test to check the new ordering, and added
an independent eight-case workflow wiring and anti-bypass test covering
missing, conditional, ignored, renamed, shell-bypassed, duplicate and
misordered gates.

## Evidence (Node 18.19.1, constrained priority, offline source only)

| Check | Before | After |
| --- | --- | --- |
| New workflow wiring/anti-bypass tests | 0/8 PASS, 8/8 FAIL (gate missing) | 8/8 PASS |
| Combined ADM-02 and negative matrix contract suite | 135/136 PASS, 1/136 FAIL (stale direct-npm ordering) | 136/136 PASS |
| Admin + Patient + API source smoke (11 files) | not run by this change before patch | 91/91 PASS |
| ADM-02 standalone source CLI | PASS | PASS |
| Negative matrix specification CLI | PASS (38 unexecuted cases) | PASS (38 unexecuted cases) |
| V4 PR branch policy source CLI | PASS | PASS |

The combined 136-check count includes the eight new workflow checks.
All results are source-only. No Node 22 build/typecheck, Nest/Prisma
runtime, PostgreSQL/Redis integration, Flutter tests, authenticated
browser checks, transport GPS, 52-case live UAT or human clinical review
were executed.

## Publication and safety

The remote `main` and `desarrollo` were observed at `c0cbd542`
through authenticated read-only SSH on 2026-11-12. This isolated fix does
not modify protected branch tips. Publishing the isolated branch must not
be interpreted as merging, deploying or approving a release.

No V3, deployed containers, database, live identities, ports or secrets
were touched. No `.env` files are included. Existing dirty integration
candidate and separate clinical security worktrees remain untouched.
