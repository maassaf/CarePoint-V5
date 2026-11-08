# CarePoint V4 — Seventeenth Wave Source Gate

Date: 2026-11-09 (Asia/Beirut)

Branch: `candidate/v4-ci-admin-otp-catalog-20261107`

Environment: isolated VPS candidate through the configured VPS SSH Gateway, Node `v18.19.1`

**Decision: GO for isolated source candidate review; NO-GO for live deployment or release cutover.**

## Delivered and verified

| Workstream | Exact result | Evidence and limitations |
|---|---|---|
| Patient Home Add Measurement | Reject non-finite parsed input before accepting/closing the dialog, preserving existing localized validation, finite values, cancellation and API fields | RED **2/3 pass, 1 expected failure** against baseline; GREEN **3/3 pass**; tamper-probe **4/4**; independent spec/quality review APPROVED. Source-contract only, no Flutter execution. |
| Patient Find Care | Prior quick-action source contracts remain unchanged | **5/5 PASS** in joint run. |
| Clinical order target privacy | Prior target-order read isolation remains unchanged | **7/7 PASS** in joint run, mocked source methods only. |
| Admin professional detail | Prior Refresh selected-detail tests remain unchanged | **5/5 PASS** in joint run. |
| Admin credential governance | Prior clean regression tests remain unchanged | **8/8 PASS** in joint run. |
| Transport Phase 5/6 | Existing saved-location and route/dispatch source patterns validated | Both existing Phase 5 and Phase 6 smoke scripts exited 0. These are source-contract tests, not geospatial or DB integration. |

Fresh combined Node18 source gate: **28 tests, 28 passed, 0 failed, 0 skipped**, executed after this wave's commits. The focused Home negative mutation demonstrates the contract rejects removal of `!value.isFinite`. The new guard is one production-line condition change; neither a backend finite-number bypass nor invalid observation persistence was demonstrated.

### Commit ledger

1. `fd8f3f6` — Home finite-measurement spec and TDD plan.
2. `8a2d403` — One-line Home finite guard plus focused source-contract suite.
3. `50136e9` — Parked transport route-behavior regression design and plan; dependency prerequisite documented.

This report documents those changes as a separate artifact. No push, merge, deployment, Docker, database write, Flutter build, external route request, or service restart occurred.

## Parallel reconnaissance outcomes

### Transport saved locations and ETA

Read-only source reconnaissance found patient-scoped saved-location CRUD, validated healthcare center selection, pickup/destination reuse, address-only input, optional route/ETA preview and dispatch ETA handling already present. The existing Phase 5/6 source smokes pass. A proposed **behavioral** regression would transpile and execute the real TypeScript service methods with mocked Prisma, routing and audit boundaries; it is parked because `require.resolve('typescript', {paths:['./services/api']})` returned `MODULE_NOT_FOUND` under Node18. No install was attempted. The detailed design and plan are committed at `50136e9`; **no behavioral regression was executed**. A secondary provenance gap—form location selection drops `placeId` and original source metadata—remains for its own requirements/test review.

### Provider facility-domain isolation

The inspected Provider, Appointment, Consent, ClinicalOrder, CarePlan, RPM alert and analytics models do **not** define a facility/tenant authorization identity. Current source access rules are provider- and patient-scoped; there is no evidence that `ProviderLocation` is a tenant-boundary authority. A specific cross-facility exploit was **not** reproduced, and adding ad hoc `facilityId` predicates would be unsound without an approved authoritative model, migration/backfill and operational policy.

### Clinical laboratory delegated writes — release blocker

The previous target-order read guard revealed a write/response mismatch. A provider holding a lab-entry capability may successfully create a laboratory result and record a SUCCESS audit on a foreign order, then receive `ForbiddenException` when the operation calls the guarded `getOrder` for its response without a treatment relationship or consent. A synthetic extraction of `enterLabResult` confirmed the operation order: create, audit SUCCESS, then denied read. `validateLabResult` has the analogous update-then-read shape by source inspection. No live database mutation or HTTP test occurred.

**Policy decision required before implementation:** either enforce target read authorization before delegated lab mutation, or preserve approved delegated write rights while returning a minimal non-PHI acknowledgement independent of target-order read. Do not widen read privileges as an incidental fix. Test atomicity, duplicate retries, audit, status and privacy for the chosen rule before release.

### Admin Organizations and 503 symptoms

The candidate Admin navigation/source lacks the exact Organizations route and the historical error message `Role is not allowed to access this resource`. Closest Transport Organization Operations use `/api/admin/transport/companies` and require `TRANSPORT_OPERATE`, already granted to ADMIN. A 503 from the Admin BFF can represent backend fetch/policy/transport failure; the backend's 403 status is normally preserved. The deployed symptom could not be tied to this source without the exact URL, failed method/status/body and deployed SHA. No speculative RBAC change was made.

### Provider authentication and OTP

The shared `CarePointLoginGate` already opens directly for Provider, supports session-aware logout and redirects after invalid session; the visual styling remains different from Admin's split-branded login and needs design/UAT. The MFA field relies on numeric keyboard and maxLength six but allows Verify/keyboard submit with short or nondigit text; backend rejects non-six-digit OTPs. The recommended test-first hardening is digits-only entry, explicit six-digit check in `submit`, and disabled Verify until valid, preserving challenge/enrollment and existing flows across Provider, Doctor, Patient and Transport. Because Flutter is unavailable and this shared auth change affects four apps, no authentication code change was made in this wave.

## Gates still pending

1. Run Flutter widget tests and authenticated Patient Home input validation with invalid/finite values on supported tooling.
2. Run supported Node22/Nest/Prisma/PostgreSQL integration tests and the full release/security gate without touching V3.
3. Resolve delegated lab write/read response semantics before production release.
4. Design and approve genuine facility/tenant isolation before its implementation; do not infer tenant roles from visit locations.
5. Identify deployed Organizations URL/status/body/SHA; complete authenticated Admin UAT for the actual route.
6. Obtain the TypeScript compiler in a separate authorized isolated toolchain before executing the parked transport behavior regression; do not silently relax its requirement.
7. Evaluate shared MFA input hardening in a Flutter-capable test environment and complete page-by-page `52/52` live revalidation before any `PRIMARY_READY` or release claim.

## Preservation and verification scope

All VPS work used only the installed VPS SSH Gateway node `vps-limited` against the existing linked candidate worktree. Three pre-existing dirty files remained present and were not read, staged or edited: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. Protected `.ci` contents, forbidden workflow/Admin auth smoke, `.env` and secrets were not inspected. No other projects, V3, ports or deployed services were changed.

**Final source disposition:** bounded candidate progress with a clean 28/28 Node source gate and independently reviewed Home guard; production readiness remains blocked by the above integration, security-policy and UAT evidence gaps.
