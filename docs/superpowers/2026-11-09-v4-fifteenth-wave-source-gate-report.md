# CarePoint V4 — Fifteenth-Wave Source Gate Report

**Date:** 2026-11-09
**Branch:** `candidate/v4-ci-admin-otp-catalog-20261107`
**Baseline commit:** `1f841f5b0070d3104afde87d5cdc3c829ef2a096`
**Plan/design commits:** `98d4aee`, `08b4397`
**Test commit:** `17aa9ad458cdf0fef84b1d9a3438e2c847e38007`
**Gate decision:** GO to retain isolated source candidate; **NO-GO** to deploy, merge, promote or certify release.

## Implemented: Admin B6 audit-export BFF behavior regressions

New `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` executes the
actual source methods `forwardAdminBinary`, `resolveAdminAccess`, signed
download `GET`, resolver and ID validation in a controlled Node18 VM. It uses
synthetic responses, requests and in-memory spies; production Next, IAM and
network modules are never imported or contacted. Exact-count TypeScript
annotation erasure and bounded source extraction fail when source shapes drift.

### Eight reproducible cases

1. Signed download ID/token bounds and GET→binary forwarding.
2. Missing cookies: locally generated 401, cookies cleared, no export fetch.
3. Failed access validation and failed refresh: local 401, no stale token export.
4. Valid access followed by backend 401: upstream message/status preserved.
5. Successful CSV: exact bytes (including a nonzero-offset array view),
   status, forwarded/default attachment headers and fixed cache/security
   headers.
6. Successful token refresh: rotated Bearer forwarded; cookies written.
7. Refresh then malformed upstream 401: bounded generic error and cookie
   write-before-clear order.
8. Rejected bounded binary read: JSON 502, no partial CSV, rotation retained.

### Test evidence

| Verification | Result | Limit |
| --- | --- | --- |
| `node --check apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` | PASS | Syntax only. |
| `node apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` | **8/8 PASS** | Executed mocked source methods, not Next/IAM. |
| `node apps/admin/scripts/v2-b6-operations-smoke.mjs` | PASS | Existing source-contract smoke. |
| Independent spec review | PASS | No Critical/Important findings. |
| Independent code/security review | PASS | Nonblocking VM/text-extraction and timeout caveats. |
| Exact-file staged Git diff check | PASS | No unrelated files staged. |
| In-memory wrong-Bearer mutation | Detected by 6 cases | Implementer-reported mutation evidence, not rerun by reviewer. |

Node version was **18.19.1**; the repository requires Node >=22.11 and the
proper production dependencies. The `noStore` boundary is an injected spy
for error paths. The bounded-response reader is mocked: tests verify BFF
handling of reader rejection, **not** actual response size enforcement.
Header forwarding/defaults are verified, **not sanitization**. Token tests
verify route shape, **not** a cryptographic signed-grant validation.

## Parallel read-only work

- **Patient Find Care:** requested Home-vs-Find Care communication split is
  already implemented in source. Recommended five focused Node source
  contracts; Flutter rendered behavior remains unverified.
- **Provider auth:** OTHER_PROVIDER login, logout/revocation and failed-refresh
  invalidation paths exist in source. New widget tests should wait for an
  actual Flutter/Dart environment; unrun tests cannot certify navigation.
- **Transport healthcare discovery:** current 500/500/200 candidate caps can
  hide valid search matches before the final 50-item response. A parameterized
  PostgreSQL query with correlated ownership EXISTS may resolve this but
  requires real PostgreSQL correctness and query-plan evidence before code
  change. The round14 ownership fix remains intact.

## Outstanding blockers and operational boundaries

1. The historical deployed Admin audit-export 401 remains **unreproduced**:
   local auth 401 and backend 401 are now regression-tested independently,
   but real session, token, server routing and browser-cookie behavior require
   authenticated UAT.
2. Node22, Next, Nest, Flutter, Prisma/PostgreSQL, CI/provenance and live
   page-by-page UAT remain NOT_RUN or blocked in this candidate worktree.
3. No production source, schema, environment, deployment or VPS service was
   changed this wave. No push/merge/release was performed.
4. The three pre-existing dirty paths (two `.ci` tests and the UAT ledger)
   were preserved without reading their contents or including them in commits.

All VPS operations used only the installed **VPS SSH Gateway** plugin.
