# CarePoint V4 — npm security remediation validation

**Source baseline:** protected `main` commit `c0cbd542882038e17be2cd075f92df1b515450a2`.
**Change branch:** `security/v4-npm-advisories-20261115`.
**Scope:** dependency security remediation and source-only tests. This branch does not merge, deploy, migrate PostgreSQL, interact with a live PSP or grant clinical UAT PASS.

## Resolution

| Library | Original lock | Rebuilt lock | Remediation |
| --- | --- | --- | --- |
| Next.js | 16.3.8 | 16.4.6 | Exact Admin dependency version |
| Multer | 2.4.0 | 2.5.0 | Root override |
| Body-parser | 2.3.0 | 2.4.0 | Root override |
| Fast-uri | 3.1.8 | 3.1.9 | Root override |
| QS | 6.16.0 | 6.17.1 | Root override |

The canonical npm lock graph digest was recalculated and versioned in `.ci/npm-package-lock.canonical.sha256`; its integrity is checked in `.ci/v4-npm-advisory-patch-contract.test.mjs` (12 positive/mutation checks, **12/12 PASS**).

The rebuilt dependency tree contains **492 package entries**, compared to 489 in the previous lockfile; resolution also changed additional allowed transitive dependencies (70 updated versions, 15 added package paths, 12 removed package paths). These are reviewed as a **non-minimal graph drift**, not misrepresented as an isolated five-package update.

## Verified execution and evidence

- `npm audit --json --package-lock-only --omit=optional`: baseline **11 total**, including **1 critical and 3 high**; remediated **5 total**, **0 critical and 0 high**, with 3 moderate and 2 low development-tool advisories.
- `npm audit --json --package-lock-only --omit=dev --omit=optional`: **0 production dependency advisories**.
- `npm ci --ignore-scripts` on Node 22, isolated Docker: **PASS**, 459 packages installed. Build subsequently invoked Prisma generation and compiled all workspaces.
- `npm run build` on Node 22: **PASS**. Admin Next.js 16.4.6 production build and 97 static pages, Prisma client, API NestJS and shared contracts/identity/security packages.
- `npm run test --workspaces --if-present` on Node 22, isolated Docker with read-only Git metadata mount: **PASS**. The earlier attempt without a Git metadata mount stopped at security control C10; that was a test-environment setup failure and was corrected before re-execution.
- Phase C10 tracked-file security scanner: **PASS**, 1,764 tracked text files, with its self-test **PASS**.
- Release UAT evidence contract: self-test **PASS** (legacy 65-case source contract) and example validation `productionAcceptance=false`.
- Admin loopback HTTP in a `--network none` container, with no host ports: **PASS**. `/clinical/login` served HTML with status 200 and `X-Robots-Tag: noindex`; unauthenticated `/` correctly returned 307 to `/login?next=%2F`.

Evidence is held on the VPS under `/opt/carepoint-v4/validation/`:
- `v4-npm-audit-baseline-20261115.json`
- `v4-npm-audit-patched-20261115.json`
- `v4-npm-security-production-only-20261115.json`
- `v4-security-npm-ci-node22-20261115.log`
- `v4-security-node22-full-build-20261115.log`
- `v4-security-full-workspaces-tests-node22-gitmounted-20261115.log`
- `v4-npm-advisory-patch-contract-20261115.log`
- `v4-security-admin-http-loopback-r2-20261115.log`

## Outstanding items, not hidden or waived

1. The remaining five moderate/low advisories originate from the NestJS CLI 11 development-tool chain, including `fork-ts-checker-webpack-plugin`, `glob`, `minimatch`, and `deepmerge`. Automatic remediation recommends a **major upgrade to `@nestjs/cli` 12**. This has not been included because it changes the development toolchain (including TypeScript) and requires independent compatibility testing.
2. This work is based on the protected `main` baseline and must be reconciled with the separately approved A1+B1+C1+D1 integrated source branch before any release candidate, deployment, or change to active V4. Green source checks are not real authenticated UAT.
3. The D1 isolated PostgreSQL acceptance, the 38 negative clinical/role-scoped UAT cases, the selected 52 UAT cases, and PSP D2 contractual verification remain separate gates.
4. PR #53 registers the manually-dispatched D1 workflow and restores the protected-main lightweight gate; it is not this security patch and it remains open. Do not automatically merge this security branch with PR #53.

**Release gate:** `PRIMARY_READY=false`. No user or patient data or production PSP has been exercised by these validations.
