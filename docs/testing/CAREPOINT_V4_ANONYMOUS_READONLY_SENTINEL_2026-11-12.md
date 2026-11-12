# CarePoint-V4 — read-only anonymous authorization sentinel

**Date:** 2026-11-12 (Asia/Beirut). **Scope:** read-only check on the
**already-deployed** V4 API listening on `127.0.0.1:4400`, with a hard-coded
allowed loopback target and no credentials.

## Verified local run

- `ops/test-v4/readonly-anonymous-authz-probe.mjs` executed once with explicit
  `CAREPOINT_V4_READONLY_ANON_PROBE=1` and a stripped process environment.
- Target `http://127.0.0.1:4400`: `GET /api/v1/health` returned **200**;
  **eight separate sensitive GET routes returned 401**: patient context,
  patient dependents, admin patients, provider jobs, clinical timeline,
  doctor/clinical roster, admin transport report runs, provider work queue.
- Read-only run timestamps (UTC): 2026-11-12T19:54:20.856Z through
  2026-11-12T19:54:21.622Z. No mutation methods, request authorization
  headers, database writes, session cookies, response body reads or real
  patient fixture data were used. The proof records status codes only.
- The accompanying Node 22 test file passed **16/16** deterministic tests
  (zero skipped), including exact target pinning, rejection of external or
  alternate targets, opt-in checking, GET-only behavior and fail-closed
  behavior for an unexpected 200 on a protected route.

## Safety and scope limitations

The existing running V4 container's exact source SHA was **not attested**. The
read-only sentinel is evidence about the deployed endpoint's *anonymous*
status, not about a newly built candidate. It does not authenticate or exercise
any of the 38 defined negative cases; those require synthetic actors, exact
policy/role decisions, request-and-state evidence and a runnable matching
candidate. It also does not constitute any of the historical 52 live UAT
cases, release validation or `PRIMARY_READY`.

The probe refuses missing opt-in, denies alternate host, port, scheme,
credentials, path, query and fragment, uses only GET, disables redirects,
sets five-second timeouts, cancels body streams without reading the bodies,
and fails on any non-expected HTTP status. It may only be pointed at an
approved loopback V4 API; never run it against V3 or an external host.

Run explicitly from a pre-checked V4 worktree with Node 22:

```bash
CAREPOINT_V4_READONLY_ANON_PROBE=1 node ops/test-v4/readonly-anonymous-authz-probe.mjs
node --test .ci/v4-readonly-anonymous-authz-probe.test.mjs
```

Keep `main`, `desarrollo`, recovery tag, deployments, protected ports, auth
sessions and existing clinical/financial databases unchanged.
