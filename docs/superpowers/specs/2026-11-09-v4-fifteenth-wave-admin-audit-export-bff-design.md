# CarePoint V4 — Fifteenth-Wave Admin Audit Export BFF Test Design

## Goal

Add executable, dependency-free regression coverage for the existing Admin B6
audit export download flow. The tests must distinguish **local missing or
unrefreshable Admin authentication (401)** from **upstream API rejection (401)**
and prove that successful CSV downloads preserve the authorized Bearer request,
binary bytes, safe download headers, and cookie behavior.

## Source findings

`apps/admin/app/api/admin/b6/[...segments]/route.ts` validates a signed
`audit-exports/{id}/download?token=...` path before forwarding it through
`forwardAdminBinary`. In `apps/admin/lib/admin-api.ts`, `resolveAdminAccess`
validates an access cookie and optionally rotates refresh credentials. Without
valid tokens, `forwardAdminBinary` returns a locally generated 401, clears
cookies, and never contacts the export endpoint. A valid Admin session can
still receive a separate **backend 401** that the proxy returns with bounded
error text and cleared cookies. The historical live 401 has not been
reproduced and cannot be attributed to either path from static source alone.

## Chosen approach and alternatives

Create a standalone Node18 `node:test` script that **executes the actual BFF
functions** extracted from the project's TypeScript files in a tightly scoped
`node:vm` harness, stripping only an explicitly asserted list of TypeScript
annotations. Inject synthetic cookies, mocked `NextResponse`, backend fetch,
bounded readers, origin check and cookie spies. Separately exercise the actual
signed-route resolver with valid/invalid synthetic IDs/tokens, or use bounded
source wiring assertions if route TypeScript extraction proves unsafe.

Alternatives considered:

- Real Next/IAM/browser UAT: needed for final acceptance but blocked here by
  the unsupported Node18 environment, missing dependencies, and no live-test
  credentials in scope.
- Text-only source regex assertions: already exist and cannot distinguish
  runtime behavior of the two 401 branches.
- Refactoring production proxy code solely for tests: unnecessary risk until
  a behavior defect is established by authenticated reproduction.

## Required synthetic cases

1. Valid signed download ID/token resolves to the binary proxy; malformed
   tokens/IDs are rejected before forwarding.
2. Missing cookies produce local 401; no backend call; clear cookies.
3. Expired access and failed refresh produce local 401; no backend call.
4. Valid access and upstream 401 produce upstream status/message; bounded text
   reader used and cookies cleared.
5. Valid access and successful CSV preserve exact bytes, status, media type,
   content disposition, `private, no-store`/`pragma`/`nosniff`, and outbound
   GET/Accept/Bearer.
6. Failed access validation and successful refresh use the **rotated** Bearer
   and write rotated cookies on successful CSV.
7. Refresh success followed by upstream 401 and malformed error JSON yields
   the generic bounded failure message, with cookie write then clear.
8. Bounded byte-reader failure yields safe 502, preserves expected cookie
   rotation and does not expose a partial download.

## Invariants and limits

- No production code changes, permission relaxation, environment changes,
  dependency installs, real network, live requests, database activity,
  deployment, push, merge or primary promotion.
- Only a new test file `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs`
  may be added by the implementer. No `.ci` file contents may be read; all
  three known user-dirty paths must remain untouched. Other forbidden files:
  `.github/workflows/v4-test.yml` and
  `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`.
- Execute only through VPS SSH Gateway against the isolated candidate worktree.
- Tests demonstrate mocked source-method behavior, **not** Next runtime,
  browser cookie delivery, actual IAM role grants, real CSV export, deployment
  state, or resolution of the historical 401.
