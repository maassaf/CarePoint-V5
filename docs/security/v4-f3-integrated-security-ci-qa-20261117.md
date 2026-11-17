# CarePoint-V4: integrated F3 security and Forgejo CI technical candidate

## Provenance and boundary

- User-selected original isolated UAT candidate: `f3c9194308d1c6efeb0d3fdfeb07c2f0a8bb241e`.
- Evaluation branch: `integration/v4-f3-security-ci-20261117`.
- The original candidate remains unchanged. **This integration is a new proposed candidate and is NOT user-approved for replacement, production promotion, or PRIMARY_READY.**
- The integration preserves the original F3 clinical source trees: `services/api/src`, `apps/admin/app`, `apps/patient-mobile`, `apps/doctor-mobile`, `apps/provider-mobile`, `apps/transport-provider-mobile`, and `packages/mobile_core`.
- Changes are restricted to: tested security toolchain/dependency manifests, canonical npm lock digest, framework-generated Admin type definitions, the Node/TypeScript dev watcher, security documentation, Forgejo CI workflow compatibility, and one correction to a legacy Admin security pagination contract test.
- No credentials, tokens, `.env` files, secrets or production datasets are included.

## Technical evidence

| Check | Result | VPS evidence log SHA-256 |
|---|---|---|
| Deterministic fresh npm install (`npm ci`) | PASS | `e91200c2fd1255d7c37e6e485afff4e79504d0f0a0cff6b5af54bfa5e37ea5ac` |
| npm vulnerability audit | PASS; 0 reported vulnerabilities at all severity levels | `25b0d3fa6b8cad42af4589bb5275088dc0103c6792b9ef76468dad7e0a42a9e2` |
| F3 Admin production build on Next.js 16.4.6 | PASS | `a4c81565558daef866dc992321bcca6f5a065771572e3121b55c1ae32eb22947` |
| F3 contracts, identity, security and TypeScript API build with Prisma prebuild | PASS | `57b989a4be8360f07bea133ea13d568873750b9e4445a8743003068cad451903` |
| Admin tests (including F3 security-audit stream) | PASS; 12 chained commands | `9e5e1f33c223c177a3dc37abccc6f7340382b76bdefe7c8aa83b8cdf2d94c4e3` |
| Full API regression suite | PASS; 130 chained commands | `0ea894731bfab36c1c23e956a1c26d4506b0547fc9c28bb71b17fd80e547d631` |
| Shared contracts, identity and security tests | PASS | `bdb6b56c69234491d2b3d1400c77d05be2026b5c44a180a7f73881e76d9f6c08` |
| Phase C2 canonical committed npm lock graph (container with read-only Git metadata) | PASS; 295 packages | `804d621e5ed7cb2a8d9e54e938020a180454001c40fec2484a274b14bc1acf13` |
| Development watcher selftest | PASS | `d2fa3c358c158db97ecc2ec759853e30ffaa82755846d2e08fcb16b80e8a5f92` |
| Legacy and new Admin security pagination assertions | PASS, including five paginated UI test cases | `027aba19f08395656b9a9fc2b645f614b32dcbbf67f602fba955ebf9af350b59` |

The logs remain in the controlled VPS validation directory. The Prisma build used hash-verified local Prisma 6.19.3 engines matching the candidate's original schema, avoiding network access from the isolated builder.

## CI compatibility

- Replaced 32 GitHub `upload-artifact` references in 31 workflows with Forgejo-patched upload action pinned to commit `16871d9e8cfcf27ff31822cac382bbb5450f1e1e`.
- Applied four GitHub/Forgejo conditional PostgreSQL/Redis service-host aliases in three workflows, retaining the original GitHub host behavior.
- Added a dedicated synthetic upload/download SHA-256 integrity workflow on the integration branch, using Forgejo-patched download action pinned to `d8d0a99033603453ad2255e58720b460a0555e1e`.
- A smoke run of this uploader/downloader passed on a separate branch. This integrated branch's own CI run still requires verification after publication.

## Reconciled legacy test

The F3 Admin security stream correctly clamps filtered event pagination with `safeEventPage`. The former `v2-admin-queue-patient-admin-smoke.mjs` expected the older expression with `eventPage`. The integration changes **only the obsolete test assertion**, requires `safeEventPage`, and explicitly rejects the older unsafe expression. Both the legacy test and the newer security-audit regression pass. The underlying UI source is unchanged.

## Outstanding release and acceptance gates

- No claim of an independently reviewed merged candidate or clean end-to-end Forgejo PR CI.
- Original UAT candidate has not been replaced; no production deployments were modified.
- Browser-based clinical journeys, human UAT evidence and the canonical 52/52 remain **0 independently verified PASS**.
- Three selected-case label equivalence decisions, eight external human evidence gates, third-party security acceptance, and deployment/rollback authorization remain outstanding.
