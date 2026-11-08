# V4 eighteenth wave: admin IAM outage handling

## Intent and scope

An IAM outage must not look like a logged-out administrator. Today `resolveAdminAccess` catches validation and refresh errors and collapses them to `null`; the JSON and binary forwarders consequently respond with 401 and clear authentication cookies, including when IAM raised `AdminAuthError(503)`. Preserve existing BFF cookies and report temporary unavailability instead; this cannot guarantee that a server-side session remains valid. This is a narrow BFF change, not a change to IAM, the resource backend, or authorization policy.

## Decision and alternatives

Use an explicit discriminated access result, distinguishing an authenticated result, the existing unauthenticated result, and IAM unavailable. Classify only `error instanceof AdminAuthError && error.status === 503` as unavailable, at both validation and refresh boundaries; preserve the existing treatment of other errors. Both forwarders handle unavailable before any resource fetch or cookie mutation, returning the same safe JSON 503 response with no-store caching. This localizes the classification and makes the two consumers exhaustively distinguish it.

An alternative is to rethrow 503 and catch it independently in both forwarders. That avoids a result type change but duplicates exception policy and risks one forwarder missing it. Treating all IAM errors as outages is rejected because it changes existing authentication and authorization behavior. Exact existing response helpers, error fields, and type names must be confirmed in source before implementation; do not infer them from this document.

## Behavioral contract

| Situation | Required behavior |
| --- | --- |
| IAM validation raises `AdminAuthError(503)` | Return safe JSON 503, no-store; no refresh attempt, no Set-Cookie or cookie clearing, no resource backend fetch. |
| Validation indicates expired/unauthorized access and refresh raises `AdminAuthError(503)` | Same 503 contract; retain both original cookies and do not fetch the resource backend. |
| Valid access token | Preserve existing forwarding, response and cookie behavior. |
| Expired access token followed by successful refresh | Preserve refresh, token rotation, and forwarding behavior. |
| Missing cookies or ordinary unauthenticated result | Preserve existing 401 and cookie clearing behavior. |
| Same-origin rejection, backend failure, or 403 | Preserve current behavior and ordering; 403 policy changes are deferred. |
| Ordinary `Error`, structural `{status:503}` without `AdminAuthError` identity, or typed non-503 error | Preserve existing authentication fallback/401 behavior; status alone is not a trusted outage classification. |

The 503 body must be generic and must not expose IAM error text, tokens, or internal endpoint details. Apply the same contract to binary requests even though the outage response is JSON. Do not alter the same-origin gate, and do not make an IAM outage trigger a resource backend request. The response must not attach rotated cookies on the outage path; cookie mutations are prohibited, not merely cookie deletion.

## Verification and constraints

Create `apps/admin/scripts/v4-admin-iam-outage-bff.test.mjs` as a Node 18 built-in-only actual-source VM harness, exercising both exported forwarders with controlled IAM, cookie, and resource-fetch doubles. Do not directly import the application graph. Assert both outage branches, status, safe JSON, no-store response headers (execute checked `noStore` source, not merely a spy), absence of all cookie mutation, and zero resource fetches, plus the preserved paths in the table. The test must execute pre-change source and fail on the real behavior before production edits, then execute the post-change source via explicit checked narrow TypeScript erasures. Adapt the exact TypeScript signature-erasure rule in `apps/admin/scripts/v4-admin-audit-export-bff.test.mjs` when the access signature changes and inject the matching `AdminAuthError` class in its VM; its existing scenarios must remain effective. Fail loudly if expected source transforms do not match.

Execution is limited to the isolated linked worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107` on branch `candidate/v4-ci-admin-otp-catalog-20261107`; verify both before edits. No push, deployment, merge, npm, TypeScript compiler, Flutter, or direct SSH. Only the root controller may commit the exact reviewed task paths after verification; implementation agents do not stage or commit. Do not read any `.ci` contents, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, or `.env`. Do not read, edit, or stage the three pre-existing modified files `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. All documents are English. This document and its plan are design-only; no production or test changes are authorized by their creation.

## Risk

The controller inspected `apps/admin/lib/admin-auth.ts` and confirmed the exported `AdminAuthError` class has a numeric `.status` and is used by `apiJson` for transport-level 503. The implementer must confirm its fixture injects the same class identity into its source-extraction VM; cross-realm or duplicated class identities could otherwise make `instanceof` miss an outage in the synthetic test. The signature-specific existing harness is also brittle and must be updated and verified with the production change. A separately observed caveat is that `refreshCarePointAdmin` invokes `verifyIssuedAdminSession`, which may revoke newly issued tokens on a downstream validation 503. This fix does not prevent that server-side revocation, restore the original refresh token, or establish later session usability.
