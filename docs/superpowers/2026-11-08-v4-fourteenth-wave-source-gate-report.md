# CarePoint V4 — Fourteenth-Wave Source Gate Report

**Date:** 2026-11-08
**Branch:** `candidate/v4-ci-admin-otp-catalog-20261107`
**Baseline:** `9541ec04538706de7f055f0adba25aebfa27cd77`
**Design commit:** `9544e2c`
**Implementation commit:** `191aba5c647ffe8bbc49aeb86459e9cb2d329a42`
**Decision:** GO to retain isolated source candidate; **NO-GO** to deploy, merge, promote or certify release.

## Completed change: healthcare-center provider ownership

In `TransportSavedLocationsService.healthcareCenters`, the candidate previously
lost the provider identity of each eligible CLINIC service and retained only
location IDs from delivery contexts. A cross-provider context could therefore
cause an active, validated location belonging to another provider to appear in
the transport healthcare-center picker.

The fix retains `service.providerId` and context `serviceId`, constructs a
per-location set of eligible service providers, and presents a location only
when its actual `(locationId, providerId)` pair matches. This preserves valid
mixed references and existing response fields, filters, and limits. No schema,
data, or environment modifications were made.

### Reproducible evidence

| Evidence | Result | Limits |
| --- | --- | --- |
| RED before source fix | 9/14 PASS, 5/14 FAIL | Synthetic fixtures reproduced cross-owner exposure. Implementer-reported RED run. |
| GREEN `node services/api/scripts/v4-transport-healthcare-ownership.test.mjs` | 14/14 PASS | Actual method extracted and executed with mocked Prisma. |
| `node services/api/scripts/v2-transport-phase5-smoke.mjs` | PASS | Source contract only. |
| `node services/api/scripts/v4-transport-healthcare-search-picker-smoke.mjs` | PASS | Flutter source contract only. |
| Independent design review | PASS | Schema and guard consistency checked. |
| Independent patch spec review | PASS | No Critical or Important defects found. |
| Independent patch quality/security review | PASS | No Critical or Important defects found. |
| Staged `git diff --check` | PASS | Exact two implementation paths. |

Runtime was Node **18.19.1**, not the required Node >=22.11. No Nest, Prisma,
PostgreSQL, TypeScript compiler, Flutter, authenticated live UAT, or release
pipeline was exercised. Test results do not imply live validation.

## Parallel recon (read-only, no source edits)

- **Patient Find Care:** separate Home and Find Care quick-action wiring already
  exists. A Node-only source-contract regression test can protect the
  communication guard and retained transport/availability actions. No Flutter
  widget/browser proof yet.
- **Provider login/session:** direct OTHER_PROVIDER login, logout, token
  revocation, and 401 session invalidation are implemented in shared Flutter
  source; real widget coverage for deep-route logout/expiry is absent and
  Flutter/Dart were unavailable.
- **Admin audit exports:** code distinguishes local authentication 401 and
  upstream export 401; synthetic BFF proof exercised local missing auth,
  upstream 401 and CSV forwarding. Historical deployed 401 is not diagnosed.
  Add comprehensive mocked BFF regression coverage before changing behavior.

## Remaining limitations and blockers

1. Existing transport discovery selects 500 modalities, 500 contexts and 200
   locations before in-memory query matching and final 50-result capping.
   Invalid foreign references can consume the location window; a separate
   bounded database-side eligibility/search design is needed for completeness.
2. Provider login appearance is not yet visually aligned with Admin; no
   Flutter runtime is installed for reliable widget UAT in this worktree.
3. Existing Admin export 401 requires authenticated reproduction with exact
   local/upstream response provenance; no claim of a live fix is made.
4. Supported Node22, TypeScript/Nest/Next, PostgreSQL, authenticated UAT,
   CI/provenance and primary-ready release gates remain NOT_RUN/BLOCKED.
5. Three pre-existing dirty paths (two `.ci` tests and the UAT release-gate
   ledger) were preserved without reading their contents or staging them.

## Safety statement

All VPS operations used **VPS SSH Gateway** against the dedicated candidate
worktree. No install, Docker, database mutation, push, merge, deploy, active
V3 modification, `.env` inclusion or credential operation was performed.
