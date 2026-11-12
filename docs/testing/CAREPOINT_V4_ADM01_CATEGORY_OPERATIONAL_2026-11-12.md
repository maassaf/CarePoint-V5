# CarePoint V4 — ADM-01 category operational badge agreement

Date: 2026-11-12. Branch:
`fix/v4-admin-category-operational-20261112`.
Based on unreleased integrated development candidate `f61ce0e`.
Status: OFFLINE_SOURCE_PASS; runtime and clinical UAT NOT_RUN.

## Defect and bounded correction

An active OTHER_PROVIDER with an inactive or missing provider
category was presented by Admin as operationally available because
the required-credential-types array was empty, while
`ProviderOperationalCredentialService.assertAccess` denies that
same category with `PROVIDER_CATEGORY_NOT_ACTIVE`.

`presentProvider` now includes an OTHER_PROVIDER category-active
guard in the `operationallyBlocked` projection and exposes
`PROVIDER_CATEGORY_NOT_ACTIVE` among its reasons. Existing account,
provider and credential-based blocks remain unchanged. Doctor roles
are not subject to Other Provider category state.

## Verification on synthetic offline fixtures

- RED before fix: 6/9 source-extracted behavior tests passed; failures
  exposed inactive category, missing category and missing mutation target.
- GREEN after fix: 9/9 tests passed, including an in-memory mutation
  which reproduces the former unsafe display.
- Legacy administrative provider/master-data smoke:
  `node services/api/scripts/v2-admin-provider-administration-smoke.mjs`
  exited 0 and reported `ADM-PRO-001..010` acceptance (source only).
- Cached TypeScript transpile parser: 0 syntax diagnostics on changed
  module. Git whitespace gate: PASS.

No Nest request, database, authorization runtime, live Admin badge,
cross-role HTTP call or human UAT is asserted by these checks. Verify
a real isolated provider and category lifecycle, including expired
licenses, before promoting the change.

No changes to V3, deployed V4, production databases, secrets,
`.env`, port mappings or protected branches were made.
