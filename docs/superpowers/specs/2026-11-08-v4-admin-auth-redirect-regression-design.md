# CarePoint V4 Admin Auth Redirect Regression — Design

Date: 2026-11-08
Status: source-reviewed design; **no new executable test or behavioral change has been validated**
Candidate baseline: `da33cb3` on `candidate/v4-ci-admin-otp-catalog-20261107`

## Intent

Protect the Admin session-expiration flow against regressions while preserving HttpOnly cookie rotation, same-origin return navigation, MFA boundaries, and existing protected routes. This design adds verification, not an authentication policy change.

## Established source behavior

- `apps/admin/proxy.ts`: valid access continues with no-store; invalid access can fall back to refresh; successful refresh rotates Admin cookies; failed/missing refresh redirects to `/login` with a sanitized `next` parameter, clears Admin cookies, and uses no-store.
- `apps/admin/lib/admin-auth.ts`: cookie clearing targets access, refresh and session names with maxAge zero. `safeReturnTo` rejects absolute URLs, protocol-relative URLs, and an authentication API prefix.
- `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`: current source-only check focuses on protected matcher shape, not fallback branching.

## Approaches considered

1. **Extend existing source assertions** — very small and dependency-free, but structural only; formatting can cause false failures, and behavior is not executed.
2. **Exercise the real Admin proxy through an isolated fixture with framework dependencies mocked only at the boundary** — stronger observation of branching, redirects, headers and three cookie expirations; needs a reviewed harness and permitted execution environment.
3. **Run authenticated browser/API end-to-end tests** — strongest acceptance evidence, but needs a supported Node runtime, test identities and isolation from live data.

**Selected sequence:** use (1) only as a low-cost preliminary guard if approved for execution, then (2) and (3) for actual behavioral acceptance. Do not label source matches as runtime proof. No existing product behavior will be changed as part of the preliminary test task.

## Acceptance matrix

| Case | Input / event | Expected observation | Evidence required |
|---|---|---|---|
| AUTH-ADM-01 | Valid Admin access | Continue with no-store, no refresh | Executable isolated fixture |
| AUTH-ADM-02 | Expired access + valid refresh | Continue with rotated access/refresh/session cookies and no-store | Executable fixture, then API test |
| AUTH-ADM-03 | Expired access + rejected refresh | `/login?next=...`, all three cookies cleared, no-store | Executable fixture, then browser UAT |
| AUTH-ADM-04 | Missing access and refresh | Same safe redirect and cookie clearing | Executable fixture |
| AUTH-ADM-05 | Allowed relative targets and adversarial `next` values, including absolute URLs, protocol-relative URLs, slash/backslash combinations and encoded forms | Review actual login navigation sink and decoding/normalization order; browser-resolved destination stays on the intended origin, local targets still work | Login-consumer source review and separately authorized browser UAT; BLOCKED until sink traced |
| AUTH-ADM-06 | Exact exclusions and similarly prefixed paths, including `/api`, `/apiary`, `/login`, `/login-help`, and protected routes | Record current matcher truth table and compare against an approved inventory of real protected routes; report coverage gaps without changing matcher | Route inventory and isolated matcher test |
| AUTH-ADM-07 | MFA challenge expired, consumed or replayed | Separate security gate: inspect MFA handlers, then specify exact response and cookie expectations before test authorization | Controlled API test; outside preliminary proxy smoke |

The fixture must observe dependency calls and actual response effects: valid access does not invoke refresh; successful refresh does not clear cookies; failed/missing refresh clears the three named cookie identities with their required scope attributes. Every tested branch returns no-store. Characterize invalid/tampered access separately from expiration. Representative excluded API handlers require their own authorization tests, independently of the page matcher.

## Constraints and non-goals

- Do not alter V3, live services, real sessions, cookies, RBAC, MFA or the current proxy as part of this design.
- Do not execute prohibited tests or retry a denied VPS command via another method. An attempt to run the existing auth-proxy smoke was explicitly denied by tool review; it remains **NOT_RUN**.
- The candidate's observed Node runtime is 18.19.1. Behavioral acceptance requires the repository-supported runtime, to be confirmed from an allowed source; this does not by itself mean a source-only script cannot execute on Node 18. No install, build, browser UAT or production claims.
- The negative-lookahead matcher excludes broad `api*`/`login*` prefixes, but no affected tracked protected page was found. The `safeReturnTo` backslash edge case has not been traced to the login navigation sink. These are open threat-model questions, **not confirmed exploits**.
- Do not touch `.env`, denied CI workflows or release ledger, three pre-existing dirty files, GitHub, or deployed environments. Forgejo remains primary; candidate worktree only.

## Exit gate

Future preliminary-test exit conditions: the source-test plan is reviewed; execution is explicitly permitted through the normal tool path; and actual output is collected and evaluated. **These conditions have not yet been satisfied.** The previously denied smoke remains **NOT_RUN**. Supported-runtime behavioral regression tests and authenticated UAT require separate authorization and evidence. Any security behavior change requires a new reviewed design and explicit authorization.
