# CarePoint V4 — Twelfth Wave Source Gate

Date: 2026-11-08 (Asia/Beirut)

## Isolated candidate

- Workspace: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`
- Branch: `candidate/v4-ci-admin-otp-catalog-20261107`
- Previous gate baseline: `8b32c0c4af0098034b64720137f28221f51a939c`
- Design/plan commit: `2b1003b`; Admin specialty parent-picker implementation: `21e84ac`
- No V3, deployments, production data, service configuration, `.env`, Node installation, main branch, GitHub or live endpoints were modified.

## Implemented and reviewed

- Admin specialty-parent selector now uses a pure, non-mutating ancestry eligibility helper. It excludes edited self/descendants, corrupt ancestor cycles, missing/malformed ancestry, and ambiguous duplicate IDs, while preserving ordering, original row references, valid inactive choices and the no-parent root option.
- An old selected parent that became invalid stays visible as a disabled selected option with a localized EN/ES/FR/AR warning and accessible error association; Save returns before the API request until an explicit correction is made. No silent reparenting to root. The API remains the authoritative concurrency/stale-data validation layer.
- An independent reviewer checked spec and quality, compared the selector against a non-memoized oracle for 73,728 graph/order/duplicate/edit cases, and exercised a frozen 30,000-node ancestry without recursion. The reviewer found one low-severity stale global-message UX issue; the implementer reproduced it with a failing test and removed the redundant global message while preserving inline feedback and unrelated server messages. Scoped re-review marked the finding ADDRESSED.

## Evidence and scope boundaries

| Gate | Evidence | Status |
| --- | --- | --- |
| Initial TDD RED | 10 tests, 0 pass / 10 expected failures on unmodified helper/UI | EXPECTED RED |
| Initial TDD GREEN | 10/10 Node 18 source/model tests | PASS |
| Feedback follow-up TDD | RED 9/10 then GREEN 10/10 after removing redundant global feedback | PASS |
| Final new test (post-commit) | `node apps/admin/scripts/v4-master-data-specialty-parent-options.test.mjs`: 10/10, exit 0 | PASS |
| Existing master-data contracts | Catalog 12/12; labels 22/22; latest-refresh, mutation-singleflight and save-feedback source smokes pass | PASS |
| Security queue status check | Existing `SecurityOperations` session and audit streams support 10/page, 2 cards/desktop row, and 1-column narrow responsive layout. `v4-security-audit-two-column-smoke.mjs`: 5/5, exit 0 after commit. No duplicate implementation added. | PASS source only |
| Git checks | Staged paths limited to four owned implementation files; cached diff check clean; committed-range `git diff --check` exit 0; only three pre-existing user-dirty paths remain. | PASS |

## Recon findings deferred (not claimed fixed)

1. **Specialty concurrency (release blocker):** Existing service ancestry reads and reparent write are not one serializable PostgreSQL transaction. Reciprocal concurrent requests can write-skew. A bounded P2034-retried serializable transaction or equivalent graph-wide locking and a real isolated PostgreSQL concurrency test are required before production safety claims. No source-only test proves this.
2. **Transport healthcare search completeness:** Existing API caps modality results at 500 and location results at 200 before applying `q`; matches beyond these bounds remain unreachable. The catalog also does not independently enforce equality between service provider and clinic-location owner, despite configuration-time checks elsewhere. A parameterized location-rooted PostgreSQL query with eligibility/ownership and literal substring behavior is a candidate design, but not implemented: schema lacks the required direct ORM relations and the correct behavior needs real isolated PostgreSQL fixtures, Unicode and performance validation.
3. **Runtime gates:** This VPS candidate has Node 18.19.1/npm 9.2.0 where the project needs Node >=22.11/npm >=10; no available Flutter/Dart/Prisma dependencies in bounded checks. Real Next.js TypeScript build, React DOM/keyboard/accessibility behavior, authenticated UAT, Nest/Prisma integration, concurrent database tests, full release gates and deployment were **NOT RUN**.
4. Laboratory order delegation and credential re-review append-only history remain domain/security decisions from the prior gate. Synthetic-data regeneration and live cutover remain deferred.

## Decision

**GO to retain the source-only specialty-parent-picker commit on the isolated candidate. NO-GO for deploying, promoting the primary branch, or declaring UAT/release complete.** Existing security queue layout needs rendered confirmation rather than duplicate code.
