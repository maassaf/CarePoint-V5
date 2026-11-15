# CarePoint V4 — NestJS CLI 12 development-toolchain compatibility

**Branch:** `security/v4-nest-cli12-compat-20261115`
**Base:** `323ca680669e8bc38f5d5a2e3f97797eb026abfb` from `security/v4-npm-advisories-20261115`.
**Scope:** source-only experimental remediation. No live API, PostgreSQL, clinical UAT, payment gateway, deployment or protected-main merge.

## Change

- NestJS CLI upgraded to `12.0.13` in `services/api/package.json`.
- Workspace TypeScript constraint remains `>=5.8 <6`; npm lock resolves root TypeScript `5.9.3`, with Nest CLI's private TypeScript `6.0.3`.
- Nest schematics `12.0.13` remains nested under the CLI.
- Fresh, canonical npm lockfile now contains **381 package entries** (compared with 492 in the validated parent security branch). This is a **major dependency-graph reduction**, not a single-version update, and requires exact-SHA CI before any release.
- Previous high-impact patches for Next.js 16.4.6, Multer 2.5.0, Body-parser 2.4.0, Fast-uri 3.1.9 and QS 6.17.1 remain pinned.
- CLI 11's vulnerable chains containing deepmerge, glob and fork-ts-checker-webpack-plugin no longer appear in the installed lock graph.

## Verified offline execution

| Validation | Result |
| --- | --- |
| `npm audit --package-lock-only --omit=optional` on new lock | **0 total**, including zero development advisories |
| `npm ci --ignore-scripts` on Node 22 | **PASS**, 348 packages installed |
| `npm run build` on Node 22 | **PASS**, Admin Next.js, shared packages, Prisma client and NestJS API |
| `npm run test --workspaces --if-present` on Node 22 | **PASS**, including API security, finance, transport and source-only release contracts |
| C10 security scanner and its self-test | **PASS** |
| Canonical lock graph SHA-256 | **PASS** |
| Dedicated Nest CLI 12 graph mutation tests | Run separately before release commit; test file: `.ci/v4-nest12-toolchain-contract.test.mjs` |

Evidence kept outside the repository:
- `/opt/carepoint-v4/validation/v4-nest12-audit-20261115.json`
- `/opt/carepoint-v4/validation/v4-nest12-npm-ci-20261115.log`
- `/opt/carepoint-v4/validation/v4-nest12-full-build-node22-20261115.log`
- `/opt/carepoint-v4/validation/v4-nest12-workspaces-test-node22-20261115.log`

## Release boundaries

This remains a separately validated **experimental security branch**, not a direct replacement for the already published minimal security patch. Official Forgejo checks at the resulting candidate SHA, branch protection, and integration with A1+B1+C1+D1 source are still required. Existing V3/V4 services have not been updated. The 38 negative cases and 52 selected clinical UAT cases still require authenticated runtime evidence, and D2 still requires verified PSP contractual behavior with D1 fallback.

**PRIMARY_READY=false.** No contract-only smoke PASS is evidence of real clinical or production acceptance.
