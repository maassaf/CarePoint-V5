# CarePoint V4 — Baseline and recovery manifest (23 October 2026)

## Recovery checkpoint: PASS

The following three annotated Git tags were created and pushed **atomically** to the private Forgejo repository `netctc/CarePoint-V4` **before any application source code was edited**. A subsequent independent `git ls-remote --tags origin` check resolved the peeled commit of each tag and matched its current source branch.

| Actual source branch | Exact commit SHA | Recovery tag | Verification |
|---|---|---|---|
| `main` | `c0cbd542882038e17be2cd075f92df1b515450a2` | `carepoint-v4-pre-profacc-20261023-main` | Local, remote peeled tag and branch SHA all equal: PASS |
| `v4/development` | `21075b86ae9660edbe1a8076fb8513d8ade62103` | `carepoint-v4-pre-profacc-20261023-development` | Local, remote peeled tag and branch SHA all equal: PASS |
| `entorno-v4` | `953dc805d97d67510a9759d2ad9410497ff08124` | `carepoint-v4-pre-profacc-20261023-entorno-v4` | Local, remote peeled tag and branch SHA all equal: PASS |

- Forgejo remote: `ssh://forgejo.167.86.92.207.nip.io:2222/netctc/CarePoint-V4.git`
- The test release at `/opt/carepoint-v4/releases/953dc805d97d67510a9759d2ad9410497ff08124` remained at SHA `953dc805d97d67510a9759d2ad9410497ff08124` with empty `git status --porcelain`: PASS.
- V3 was not accessed or modified. `main` was not edited, pushed or merged.
- These are annotated tags; **remote tag immutability beyond the commit record has not yet been separately verified**. Forgejo protected-tag settings should be inspected by the repository administrator and, if supported, enforce a rule protecting `carepoint-v4-pre-profacc-20261023-*`. Never rewrite or delete these tags.

## Isolated feature workspace

- Worktree: `/opt/carepoint-v4/worktrees/professional-acceptance` (sibling of, not inside, deployed releases).
- New local branch: `feature/v4-professional-acceptance` from verified `v4/development` commit `21075b86ae9660edbe1a8076fb8513d8ade62103`.
- No direct changes to `main`, `entorno-v4` or any V3 runtime are permitted by the implementation plan.

## Source-aware test contract (supersedes proposed Jest commands)

Repository inspection on the feature worktree revealed:

| Area | Observed contract / action |
|---|---|
| Package manager | `npm@10.9.2`, top-level `package-lock.json`; Node currently available at `v18.19.1`. |
| API unit / contract | Existing `services/api/test/*.test.mjs` and `*.test.cjs` use Node's test runner; run `node --test services/api/test/<actual-file>.test.mjs` from repository root for dependency-free suites, or the equivalent verified command for TypeScript-backed suites. |
| API full regression | `npm --prefix services/api test` is a broad chain of project-specific smoke scripts. Run after installing dependencies **only after explicit environment/dependency checks**. |
| API typecheck | `npm --prefix services/api run typecheck` invokes Prisma generate and `tsc`; test environment must provide matching dependencies and tools. |
| API Jest/e2e/lint | No `jest`, `vitest`, `test:e2e`, or `lint` script was found in `services/api/package.json`; the implementation plan's provisional commands are **not executable as written** and must use the existing Node test harness or a deliberately added tested runner. |
| Prisma | `services/api/prisma/schema.prisma` plus module-specific `.prisma` files and migrations; inspect actual Prisma configuration before schema edits. |
| Flutter | `apps/patient-mobile`, `apps/doctor-mobile`, `apps/provider-mobile`. `flutter` is **not installed** on the inspected VPS host; use an isolated Flutter-capable runner for later analysis and widget/build tests. Do not report them PASS until observed. |
| Dependencies | Neither worktree-root nor API `node_modules` exists in this new worktree. Avoid implicit install side effects; prepare isolated dependency strategy. |
| Financial integration | Actual modules are `services/api/src/modules/billing/`, `claims/`, and `admin-finance/`, not `services/api/src/modules/finance/`. Existing payment, refund and insurer semantics must be inspected before implementation. |
| Legacy coverage | Existing tests include `telehealth-financial-clearance.engine.test.mjs`, `telehealth-financial-join.contract.test.mjs`, and provisional-booking shadow tests; incorporate these into baseline. |

## Recovery procedure (no protected-branch reset)

If reverting is necessary, verify the tag's peeled commit and **create a new recovery branch** from it; open a Forgejo PR through the normal gates or re-deploy a previously recorded **V4** image. Never force-push `main`, relocate the tag, or reset V3. Example for the test checkpoint:

```bash
git fetch origin --tags
git rev-parse 'carepoint-v4-pre-profacc-20261023-entorno-v4^{}'
git switch -c recovery/v4-profacc-20261023 carepoint-v4-pre-profacc-20261023-entorno-v4
```

For a deployed release, code recovery is separate from any additive V4 database migration. Preserve ledgers and compensate safely; never assume `git checkout` reverses a schema migration.

## Change control

This baseline is documentation only. Tasks 1–13 require RED/GREEN tests and commits on the isolated feature branch, then protected Forgejo PR checks before any V4 promotion. No V4 rollout is authorized solely by this manifest.
