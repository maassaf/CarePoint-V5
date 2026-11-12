# CarePoint-V4 — 23 policy-independent negative cases: execution readiness plan

**Date:** 2026-11-13 (Asia/Beirut). **Status:** PLAN / NOT_RUN.
**Source of authority:** `docs/testing/v4-negative-regression-inventory.json`
plus the 38-case Markdown matrix. These case IDs are not the 52-case live
UAT program or the 90 historical page-level PASS records.

**Safety boundary:** policy-independent means the *expected rule* is already
specified; it does **not** mean an authenticated exact-SHA integration test is
completed or ready to run without synthetic identities, permissions, fixtures,
service isolation and evidence. Do not flip a status to PASS from source,
mocked or unauthenticated HTTP evidence.

## Workstream T — transport discovery and role denial (2)

`TR-NEG-02`, `TR-NEG-06`.

Use a synthetic assigned-versus-unassigned transport request, GROUND and AIR
other-provider roles, plus separately suspended, invalid-category, expired
credential and wrong-role actors. Test raw API HTTP response, no identifying
preassignment patient payload, no cross-mode disclosure, and all authorization
denials. Production-equivalent MFA enforcement requires its own evidence.
Requires a disposable, exact-commit API with real RBAC and transport fixtures;
no external dispatch or real tracking location. **Current status NOT_RUN.**

## Workstream P — patient dependent identity boundaries (4)

`PAT-NEG-03`, `PAT-NEG-04`, `PAT-NEG-05`, `PAT-NEG-07`.

Use synthetic principal SELF, authorized dependent D, a different patient's
non-authorized dependent and a session refresh/revocation barrier. Cover
revocation at S1→S2, switching SELF→D→SELF across persistent widgets, delayed
old-SELF network response and cross-account mutation denial. Capture real
Flutter/widget and isolated authenticated API behavior separately; a widget
mock alone is not a signed-off HTTP UAT. Preserve fail-closed questionnaire
restriction pending approved scope. **Current status NOT_RUN.**

## Workstream A — Admin observation unit master and activation (11)

`ADM-NEG-01`, `ADM-NEG-02`, `ADM-NEG-03`, `ADM-NEG-04`, `ADM-NEG-05`,
`ADM-NEG-06`, `ADM-NEG-07`, `ADM-NEG-08`, `ADM-NEG-09`, `ADM-NEG-10`,
`ADM-NEG-11`.

Bootstrap only synthetic Admin role and disposable `ObservationType`, units,
versions, observations and audit records. Verify generic PATCH and dedicated
status routes reject deactivation of active-version canonical/allowed units,
strict invalid booleans, atomicity of mixed payload, unreferenced deactivation
and reactivation, labels-only edits and missing-ID 404. Validate the
activation/deactivation race on PostgreSQL 16 with a distinct fixture and
assert no ACTIVE version references an inactive unit after the race. Existing
source/Prisma tests provide valuable prechecks but **do not** count as these
11 HTTP UAT PASS results. **Current status NOT_RUN.**

## Workstream F — refund reservation / idempotency without live PSP (6)

`FIN-NEG-05`, `FIN-NEG-06`, `FIN-NEG-07`, `FIN-NEG-10`, `FIN-NEG-11`,
`FIN-NEG-12`.

Use disposable providers, invoices, captured payments and a deterministic
**test-only** PSP adapter to verify immutable same-key fingerprint, reserved
PENDING capacity, concurrent admission, bounded P2034 settlement retry,
post-commit idempotent replay and cross-provider denial. Record the exact
limits and request IDs, prove no extra ledger rows or double refunds, and
never call a live PSP or release a real refund. Reconciliation and terminal
PSP status still require the separately pending FIN-01 provider decision;
these six invariants alone cannot approve the full refund lifecycle.
**Current status NOT_RUN.**

## Parallel execution order and resource caps

Run independent T/P/A/F fixture groups with separate schemas or disposable
containers, immutable named case IDs and no shared live state. Start no more
resource-intensive jobs than the VPS can safely support; Node/Flutter/Prisma
compilations already consume substantial CPU/RAM in Forgejo Actions.
Prefer source/mock checks first, then isolated PostgreSQL integration, then
credentialed HTTP and actual browser/Flutter device UAT when exact served
source SHA and disposable accounts are attested. Do not direct any data reset
at pre-existing V3, V4, Forgejo, other projects or shared databases.

Every case must retain: ID, exact served API/client SHA, environment and
fixture ownership, authenticated role, approved expected and observed status,
request/response metadata (redacted), start/end times, tester, evidence URI,
cleanup confirmation, reviewer and linked issue if FAIL. A `NOT_RUN` state
cannot silently transition to PASS from a successful CI source suite.

**Blockers not solved by this plan:** the complete approved 52-case UAT
inventory is still unidentified; 15 other negative cases require policy
approval; no new candidate deployed SHA, browser/role-specific runtime
sessions, approved refunds or independent reviewer evidence exists for these
23 cases. `PRIMARY_READY` remains NOT_ESTABLISHED.
