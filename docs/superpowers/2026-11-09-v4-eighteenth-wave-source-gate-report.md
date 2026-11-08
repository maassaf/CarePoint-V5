# CarePoint V4 — Eighteenth-Wave Source Gate

Date: 2026-11-09 (Asia/Beirut)

**Decision: GO for further review in the isolated candidate; NO-GO for release, merge, push or deployment.**

Branch: `candidate/v4-ci-admin-otp-catalog-20261107`

Linked candidate worktree: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`

Last verified implementation/documentation SHA before this report: `7e8f59b`

Execution: configured VPS SSH Gateway only; Node `v18.19.1`.

## What changed

The Admin BFF previously swallowed IAM validation failures and attempted refresh when available; failed refresh or unavailable credentials became `accessToken:null`, producing local 401 and cookie clearing. Typed `AdminAuthError(503)` could therefore trigger unwanted refresh/rotation or be misreported as unauthenticated. The isolated candidate now distinguishes that specific temporary IAM outage from the existing authentication fallback and unauthenticated outcomes. Both proxies return a generic JSON 503 with `no-store`, without clearing or rotating cookies, initiating a resource backend request, or attempting refresh after validation itself returns 503. Existing handling for ordinary errors, structurally similar but untyped errors, 401, 403, backend responses and successful refresh rotation remains unchanged.

This change protects **BFF cookie handling**, not guaranteed server-side session survival: the separate `refreshCarePointAdmin → verifyIssuedAdminSession` path may revoke freshly issued session tokens after a downstream 503, and remains deferred.

## Verifiable TDD and regression evidence

| Gate | Observed result | Scope |
| --- | --- | --- |
| New Admin outage harness, RED before code change | 8 of 14 passed; **6 intentional behavioral failures** (wrong 200/401 instead of 503); no source-VM compile error | Demonstrated existing incorrect behavior for JSON and binary forwarding. |
| New Admin outage harness, GREEN after code change | **16/16 PASS** | Actual-source extracted forwarders, resolver and no-store, with controlled IAM/cookie/resource boundaries. |
| Existing Admin audit export B6 harness | **8/8 PASS** | Existing forwarding, download, rotation, error-bounding and cookie behavior retained. |
| Combined source gate, fresh after three commits | **52 tests, 52 PASS, 0 fail, 0 skipped** | Eight Node built-in script files across Admin, Patient quick actions/Home and clinical order target-read privacy. **Not** the separate 52/52 live visual UAT. |
| Transport Phase 5 saved locations + route preview source smoke | Exit 0, acceptance text reported | Source-contract only, no route-provider calls or geospatial integration. |
| Transport Phase 6 dispatch + ETA lifecycle source smoke | Exit 0, acceptance text reported | Source-contract only, no dispatch service or database run. |
| Git diff/index preservation | Exact paths reviewed; no staged changes after commits; three pre-existing modified files remain | No forbidden file contents inspected or changed. |

The controller reran the combined eight-script Node source gate after commits, observing `1..52`, `pass 52`, `fail 0` and exit 0. It also reran both transport source smokes, each exit 0. The project's full Node 22 build/TypeScript/Nest/Prisma suite, Flutter/Dart tests, database concurrency cases, browser-authenticated UAT and production services were **NOT_RUN**; the VPS only exposed Node 18, and no packages were installed.

## Independent review

- Admin IAM design and plan: **APPROVE** after clarification of typed-error classification, no-refresh outage behavior, and the existing test harness's class identity.
- Task-level code review: **SPEC APPROVE; CODE QUALITY APPROVE**, no Critical or Important findings.
- Whole-wave final review: **GO isolated source candidate; NO-GO release**, no Critical or Important findings.
- Two non-blocking test-maintenance notes are recorded: assert the exact parsed generic JSON 503 body (currently only JSON type and secret absence are checked), and simplify one redundant `502` expectation conditional. The production responses currently use an explicit generic literal; no disclosure was observed.

## Commit ledger

1. `7a556ce` — `docs(v4): plan admin IAM outage classification` (design + implementation plan).
2. `a9d467f` — `fix(admin): preserve cookies during IAM outage` (Admin proxy + new and adapted source regression tests).
3. `7e8f59b` — `docs(v4): register eighteenth-wave deferred decisions`.

The full policy register is `docs/superpowers/2026-11-09-v4-eighteenth-wave-deferred-decisions.md` and was separately approved as documentation. The worktree and branch are intentionally preserved. No remote push or merge was attempted.

## Deferred clinical and operational decisions

| Area | Status and next decision |
| --- | --- |
| Lab delegated writes followed by target-read 403 | **Policy blocked.** Choose A: require target-order read basis before mutation, or B: return a strictly minimal operation receipt while retaining separate read authority. External import READY/result ENTERED mismatch is inferred from source control flow, **not DB-reproduced**. |
| Shared MFA across Patient/Doctor/Provider/Transport | **Runtime NOT_RUN.** UI may submit malformed or short code; backend enforces six ASCII digits. Confirm trimmed six-digit UI guard and test in Flutter-capable environment. |
| Patient Transport place identity | **Decision deferred.** Selection loses optional `placeId`/source metadata; route can still use coordinates/address. Agree provenance semantics; do not claim an ETA bug. |
| Auth-helper revocation on downstream 503 | **Separate security policy/test needed.** BFF cookie preservation does not prove refresh token remains valid. |
| Provider facility tenancy | **Carried forward, not re-assessed in this wave.** Seventeenth-wave source report identifies absent authoritative facility tenant identity in inspected models; require a designed isolation model before facility predicates. |
| Admin Organizations historical 403/503 | **Carried forward, not re-assessed in this wave.** Seventeenth-wave source report requests exact deployed URL, method/status/body and SHA before diagnosis. |

## Remaining release gates

1. Test Admin IAM failure/expiry and refreshed-session recovery in a supported Node 22 staging stack with actual Next/IAM cookies and session store; verify server-side revocation policy separately.
2. Run full TypeScript, Nest/Prisma/Postgres integration and security suites in approved isolation; do not overlap or modify V3 services.
3. Run Flutter widget/auth and Patient Home tests for all affected apps on a Flutter-capable toolchain.
4. Select clinical lab delegated-write policy and verify privacy, durable state, retries, audits and concurrent validation.
5. Resolve transport provenance semantics and execute parked behavior-level route/ETA tests when TypeScript tooling is available.
6. Complete authenticated page-by-page visual/operational UAT, including the **separate historical goal of 52/52 live revalidation** described in `docs/superpowers/2026-11-09-v4-seventeenth-wave-source-gate-report.md`, before any `PRIMARY_READY`, merge or deployment approval. This was **not assessed** by this wave's 52 Node tests.

## Guardrails and disposition

Only the linked V4 candidate was written. The following pre-existing dirty paths remain user-owned and were neither read nor staged: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. No `.ci` contents, excluded workflow/global-auth smoke, `.env`, secrets, database, Docker, live HTTP, installation, V3 app or deployment was touched.

**Status:** bounded source-level improvement demonstrated and independently reviewed; release readiness remains **NO-GO** pending the listed tooling, clinical-policy and live-UAT evidence.
