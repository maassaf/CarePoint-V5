# CarePoint-V4 isolated security build and regression evidence

## Source and change scope

- Review branch: `security/v4-next-safe-tsc-build-20261117`.
- Baseline: `c0cbd542882038e17be2cd075f92df1b515450a2`.
- Upgrade Next.js `16.3.8` → `16.4.6`, root Multer override → `2.5.0`.
- Replace `@nestjs/cli` with direct TypeScript for release builds; supply a Node.js/TypeScript development watcher.
- This branch is **not** the selected clinical F3 candidate. Nothing here was deployed to active V3/V4, merged into main, or approved for production.
- No secrets, credentials, tokens or `.env` files are included.

## Evidence (private execution logs on the VPS)

| Control | Result | Log SHA-256 |
|---|---|---|
| Clean `npm ci` dependency installation | PASS | `e91200c2fd1255d7c37e6e485afff4e79504d0f0a0cff6b5af54bfa5e37ea5ac` |
| Next.js 16.4.6 production build | PASS | `c3af28fb827767028b9fc7f65df886229a613fc3eb342e7aa73f5ddb7a3626e6` |
| Prisma prebuild and TypeScript API release build | PASS | `8861d8f11d2213ecc45acf46a5992a98452361cf3a18022a1b19db6026d5be8c` |
| Admin application regression tests | PASS | `1478d8234e15198219d12b5c166529301a4e96ed30e550b71173e24c90bf3cc8` |
| Contracts, identity and security tests | PASS | `b62579fae1d8a131ea299e7879ee4edfc68dfc40ba7ae560becaec9777f982d5` |
| API regression (129 chained test commands) | PASS, 129/129 | `a2710e748c67c09046f2de320b022e1d1399017057978874a13d8bdd0f2b7f4c` |
| Post-install `npm audit --audit-level=moderate` | PASS, zero reported findings at every severity | `25b0d3fa6b8cad42af4589bb5275088dc0103c6792b9ef76468dad7e0a42a9e2` |
| Development watcher self-test | PASS | `d2fa3c358c158db97ecc2ec759853e30ffaa82755846d2e08fcb16b80e8a5f92` |

Source execution logs are retained in `/opt/carepoint-v4/validation/`, not committed with the code.

## Build fidelity

A separate direct TypeScript build of the selected F3 candidate generated 395 JavaScript files, all 395 byte-for-byte equal to its original Nest CLI build. Its main entrypoint and the entrypoint generated during this security branch's build share SHA-256 `fb6457718dc63383109be9b3980e7ae29309cf7aa56c9422dded493ce7b576e3`; that entrypoint match does not imply equality of all source modules across the two different commits.

An initial offline API build could not download Prisma engines. The successful build reused checksum-matched local Prisma 6.19.3 engines and generated its client from the identical schema (SHA-256 `dc07d07998071fd514ded0c0b11b2997cbcc6d938f6abf6817a829b31ad2fe2a`). Binary caches were **not** added to Git; a clean CI runner must provision Prisma engines normally.

Next.js updated tracked `apps/admin/next-env.d.ts` to reference framework-generated route types during the build.

## Gates still open

The combined clinical candidate branch has not been integrated or independently reviewed; official Forgejo CI and browser-level clinical acceptance are still required. The canonical 52/52 UAT count remains **0 verified clinical PASS**, with three selected-label decisions and eight external-evidence gates outstanding. The production cutover and PRIMARY_READY approvals remain **not authorized**.
