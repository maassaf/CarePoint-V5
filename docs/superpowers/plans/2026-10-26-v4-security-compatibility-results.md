# CarePoint V4 — Security/Compatibility Gate Evidence (2026-10-26)

## Scope and rollback

Isolated worktree: `/opt/carepoint-v4/refund-uat-candidate-20261026`, branch `uat/v4-refund-reservation-cap-20261026` (PR #49).

Recovery tags were created and verified in Forgejo **before any source modification**:

- `recovery/v4-20261026-entorno-v4-953dc805` → `953dc805d97d67510a9759d2ad9410497ff08124`
- `recovery/v4-20261026-development-d42510d4` → `d42510d42453025cbd96ae7397d22c4ee7e23428`
- `recovery/v4-20261026-uat-pr49-eeba5e26` → `eeba5e266b96efe13347f4a4bfebe5d7c8aeb123`

No main, V3, deployed V4, database, or LIVE mutation is part of this change.

## Minimal dependency remediation

- Direct Admin Next.js: `16.3.8 → 16.4.3` and aligned `@next/env` / `@next/swc-*` optional binaries.
- Root transitive overrides: Multer `2.4.0 → 2.5.0`, body-parser `2.3.0 → 2.4.0`, fast-uri `3.1.8 → 3.1.9`.
- body-parser's permitted `qs` dependency: `6.16.0 → 6.16.1`.
- Precisely 14 package resolution versions changed in the lockfile; no blanket dependency or Node/Prisma upgrades.
- Next `next-env.d.ts` generated type imports were validated both with and without an existing `.next` directory.

Dependency refresh was performed in temporary directories under Node 22 / npm 10, then the validated lockfile was copied atomically into the isolated candidate. Temporary forced npm resolution was scoped to the direct Next package; `npm audit fix --force` was **not** run.

## Tests actually executed after the dependency patch

| Gate | Result | Evidence |
|---|---|---|
| `npm ci --include=dev --ignore-scripts` (isolated) | PASS | 456 packages installed |
| `npm audit --audit-level=moderate` | PASS | 0 reported vulnerabilities |
| Contracts, identity, security and API builds | PASS | Prisma Client generated, Nest build succeeded |
| Admin `next build` | PASS | Next 16.4.3, TypeScript and 99 generated pages |
| Admin `typecheck`, including masked clean `.next` | PASS | 0 TypeScript errors |
| Full Admin workspace test suite | PASS | Includes 8 refund-cancel tests |
| Full API workspace test suite | PASS | Includes repository static security gate C10 |
| Refund race / reservation tests `.ci/v4-refund-*.test.mjs` | PASS | 6/6 |
| Refund UAT reconciliation/retry contracts | PASS | 27/27 |
| Shared contracts/identity/security tests | PASS | 3/3, 18/18, 1/1 |
| Canonical npm lock integrity `.ci/verify-npm-lock.mjs` | PASS | 489 package paths, renewed pinned SHA-256 digest |
| Full V4 source contracts | PASS | 115/115 |
| Git-dependent security contract | PASS | 1/1 |
| Full V4 compiled contracts | PASS | 113/113 |
| `git diff --check` | PASS | No whitespace errors |

The 41 refund-specific tests above are 6 reservation/race + 27 reconciliation/retry + 8 Admin cancellation tests. The 115-source, 1-git-toolchain and 113-compiled smoke suites were rerun in isolation after the dependency patch. The 44 external integration scripts remain a separately gated inventory, not claimed as executed here.

## Testing-environment rulings

1. The existing Docker test image runs npm with `omit=dev` by default, excluding the Nest CLI. We used `npm ci --include=dev` within the isolated worktree; the image and deployed services were not changed.
2. The Docker test image omits `git`, required by API's repository security scanner C10. Git was installed inside an ephemeral test container, with the worktree Git metadata mounted read-only. The subsequent full API suite passed.
3. No production runtime behavior was patched to change compressed HTTP payload handling; version-specific security patches address the reported package advisories with fewer semantic changes.
4. The canonical lock digest was updated for the reviewed dependency graph; the integrity gate remains enforced.

## Remaining release controls

- Push the verified commit to existing PR #49 only, preserving `main`, `v4/development` and `entorno-v4`.
- Confirm mandatory Forgejo CI jobs actually run and pass (especially Node full/security audit). Do not count skipped CodeQL as a PASS.
- Do not merge, redeploy or touch production without green gates and the explicitly approved release workflow.
