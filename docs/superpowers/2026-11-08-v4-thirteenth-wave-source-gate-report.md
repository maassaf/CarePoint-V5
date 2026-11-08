# CarePoint V4 — Thirteenth Wave Source Gate

Date: 2026-11-08 (Asia/Beirut)

## Candidate and scope

- Existing isolated worktree: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`
- Branch: `candidate/v4-ci-admin-otp-catalog-20261107`
- Previous baseline: `8453b3d87257a901b2b9c888a311978f397ef43d`
- Design and plan: `e376064`; nullish fallback clarification: `c92e434`; implementation: `24d7f53`.
- No V3/live service, `.env`, main branch, deploy, migration, credential, test data or database changes.

## Completed source change

Admin Security Operations now uses a pure label helper for denied authorization events whose object type is `API_ROUTE`. It renders `GET · API_ROUTE`, `POST · API_ROUTE`, `PUT · API_ROUTE`, `PATCH · API_ROUTE`, or `DELETE · API_ROUTE` only when the existing projected method is an exact uppercase allowlisted value. For malformed or unsupported methods the text remains the generic `API_ROUTE`.

The helper does not read the raw request URL, object ID, token, permission set or audit metadata, and deliberately ignores even a malicious `targetRef` on the matching denied-route shape. Other event targets preserve the original `targetRef ?? objectType` behavior, including an empty-string target. The BFF, backend auth guard, security workspace output, privileges, filters, event action/result, severity, audit pagination and two-column layout remain unchanged.

## Verification evidence and limitations

| Gate | Evidence | Result |
| --- | --- | --- |
| TDD RED | New focused tests against unchanged production source: 0/5 with missing helper/UI wiring failures | EXPECTED RED |
| New helper/UI source TDD GREEN | `node apps/admin/scripts/v4-security-event-target-label.test.mjs`, Node 18.19.1, 5/5 exit 0 | PASS |
| Existing security layout/paging source smoke | `node apps/admin/scripts/v4-security-audit-two-column-smoke.mjs`, 5/5 exit 0 | PASS |
| Existing B6 Admin export source smoke | `node apps/admin/scripts/v2-b6-operations-smoke.mjs`, ADM-089/102/111/112 source acceptance | PASS |
| Independent privacy code review | 23 additional malformed/coercion/getter edge assertions, 23/23; spec/quality PASS, no defects found | PASS source-only |
| Exact path Git verification | Four implementation files staged, cached `git diff --check` exit 0, separate commit `24d7f53` | PASS |

These are **dependency-free Node 18 source and pure-helper/model checks**, not Next.js compiled runtime, real authorization/API, React UI behavior, accessibility UAT, or release approval. Node >=22.11/npm >=10 and installed application/Prisma/Flutter dependencies remain unavailable in the isolated VPS worktree; broad `npm test`, PostgreSQL acceptance and live UAT were **NOT RUN**.

## Parallel read-only reconciliation

1. **Patient Find Care**: current Flutter code already hides Notification Centre and Secure Messages in Find Care through `includeCommunications: false`, while Home retains them; urgent-help, Schedule transport and Availability actions remain outside that guard. No duplicate edit warranted; Flutter widget/UAT not run.
2. **Provider portal**: `apps/provider-mobile` is the current Flutter Web provider app. Direct login, persistent logout, server best-effort revoke and on-request 401/failed-refresh return to login exist in source. Its login visual layout is not yet equivalent to Admin's branded two-column design; runtime visual and widget tests are unavailable.
3. **Historical prescription composer exception**: current candidate does not contain `apps/provider` or the `resolvedPatientId` symbol in searched tracked provider/admin/mobile/API sources. Absence does **not** prove the historical defect fixed; locate the correct Provider Web source revision or original stack trace before patching.
4. **Historical audit export 401**: current Admin B6 download flow already uses same-origin BFF binary forwarding with token grant and HttpOnly session bearer/refresh handling. Unauthorized vs forbidden/expired grant responses are distinct. No live authenticated reproduction was performed, so the historical issue remains unclassified.
5. **API-route detail projection**: the security workspace deliberately does not expose raw `request.url` to cards; a future trusted route-template design may add safe route names after explicit privacy/runtime review. This wave shows only safe method context, not actual route text.

## Deferred release gates

- Real PostgreSQL serializable concurrency safety for specialty reparenting remains unproved.
- Complete healthcare-center search is still limited by pre-query caps, and catalog service/location ownership equality requires a database-level acceptance design.
- Laboratory order mutation delegation and credential review-history policy remain unresolved.
- Supported Node/Flutter/Prisma build, authenticated Admin/Patient/Provider UAT, source provenance, primary promotion and deployment are not approved.

## Decision

**GO to retain the isolated source candidate change; NO-GO for V4 release, deployment or primary promotion.** Continue small independent fixes only where behavior and test evidence are available; keep blockers explicit and protect the existing services.
