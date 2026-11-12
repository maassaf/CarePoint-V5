# CarePoint V4 — SEC-05 Clinical logout revocation evidence

- Date: 2026-11-12
- Branch: `fix/v4-clinical-logout-revocation-20261112`
- Base: `f61ce0e` (unreleased integrated candidate)
- Status: OFFLINE SOURCE BEHAVIOR VERIFIED; LIVE/UAT NOT_RUN

## Corrected behavior

Prior clinical logout called `revokeCarePointClinicalSessionBestEffort`,
swallowed backend errors, cleared browser cookies and always returned
`authenticated:false` without distinguishing remote revocation.

The updated route first tries strict revocation with access token and
session ID. On failure, a refresh token (when present) is exchanged and
the rotated session is revoked strictly. Only a successful server delete,
or the complete absence of session cookies, reports
`serverRevocationConfirmed:true`. All other outcomes are reported
`serverRevocationConfirmed:false` with HTTP 503 and an explanatory
message; when the endpoint is reached, its response clears the three
clinical cookies even if backend revocation cannot be confirmed.
Cross-origin 403 behavior is unchanged.

The clinical workspace checks the response instead of redirecting
unconditionally. Unconfirmed revocation or a network request failure
routes to the sign-in page with a warning marker, displayed in English,
Spanish, French and Arabic. A failed browser request cannot by itself
prove that local cookies were cleared or the server session revoked;
the localized warning explicitly avoids claiming either.

## Bounded source-level evidence

| Check | Before | After |
| --- | --- | --- |
| Synthetic behavioral tests extracted from actual TS route + UI source contract | 1/9 PASS, 8/9 FAIL | 9/9 PASS |
| TypeScript cached-compiler syntax transpilation for three changed TS/TSX files | not run | 0 parser diagnostics |
| Existing Admin clinical governance smoke | not run | PASS |
| `git diff --check` | not run | PASS |

Tests cover trusted-origin rejection, no-cookie no-op, normal revoke,
expired access token with valid refresh, rotated revocation failure,
refresh failure, refresh-only session recovery, no-refresh revocation
failure and four-locale UI warning propagation. Mocks are synthetic;
no actual external session or browser cookie jar was exercised.

## Remaining acceptance gates

Use exact built revision on isolated Node 22/npm 10 runtime and
disposable identities. Verify actual Next.js build and HTTP headers,
same-origin rejection, cookies in the browser and backend session rows,
access-expired/refresh-valid scenario, retry failure statuses, responsive
UI in all four languages, and concurrent logout/session refresh races.
Review with security and clinical owners before release.

No live credentials, patients, session cookies or databases were used.
No `.env` or secret files were accessed or committed. Protected
branches, V3, deployed services, ports and other worktrees were unchanged.
