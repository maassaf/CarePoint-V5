# CarePoint V4 — Thirtieth Wave Source Gate

**Date:** 2026-11-09

**Candidate:** `candidate/v4-ci-admin-otp-catalog-20261107`

**Worktree:** `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`

**Starting HEAD:** `771cff1`

**Implementation commit:** `2f30eb3c21d418df5473eaf5774dcdfdd6737a4b`
**Decision:** **PASS — bounded source-contract gate only**; production release/UAT **NOT_READY**.

## 1. Source change and invariant

The persistent onboarding `reject` transaction now rejects a missing provider or a provider whose `class` does not match the onboarding `kind` with `ConflictException("Provider domain does not match onboarding.")`. The guard executes immediately after the transaction-local provider lookup and **before** credential archival, provider status changes, governance history, or the onboarding state change. Rejecting an application can no longer silently mark onboarding `REJECTED` when the provider row is absent, or archive a provider of a mismatched domain.

For a matching provider, the existing credential archive, provider update, conditional governance-history creation, and onboarding update retain their existing arguments and transaction placement. No changes were made to `approve`, the archive helper, schemas, routes, authentication, deployment configuration, or V3. `ProviderClass` remains `DOCTOR` or `OTHER_PROVIDER`; transport provider categories do not introduce a third class in this correction.

## 2. Evidence: behavioral RED → GREEN → mutation

The new Node source-contract script extracts the **actual** `reject` method from the TypeScript source without modifying its body, and supplies controlled transaction, archive, permission, and audit collaborators. It is a source-level behavioral test; it does not instantiate Nest, run Prisma, or connect to PostgreSQL.

| Gate | Observed on Node v18.19.1 through VPS SSH Gateway | Interpretation |
| --- | --- | --- |
| Pre-fix RED | Exit 1; **13 PASS / 8 FAIL**, 0 cancelled/skipped | Eight meaningful missing-provider/mismatched-class cases exposed the old behavior. |
| Patched focused GREEN | Exit 0; **21 PASS / 0 FAIL**, 0 cancelled/skipped | Provider absence and class mismatch throw the expected conflict before archive/writes; existing matching-provider and validation controls pass. |
| `R29_MUTATE=1` | Exit 1; **13 PASS / 8 FAIL**, 0 cancelled/skipped | Removing the guard **only in test memory** restores behavioral failures, not a loader/extraction failure. Production source was not mutated. |
| Combined 11-script source suite | Exit 0; **91 PASS / 0 FAIL**, 0 cancelled/skipped | Previous 70 checks plus 21 new focused checks passed on the candidate. |
| Scoped staged Git whitespace check | Exit 0 | Exactly five authorized paths were staged for implementation commit. |
| Independent final task review | **PASS, no blocking findings** | Reviewer separately observed focused GREEN, meaningful mutation failures, and the minimal production diff. |

The contract test SHA-256 at verification was `a29606982920ea38ef360351eb2b21c131f5a21051c207bb0cf1e917c15f53ad`. The patched service SHA-256 was `29de113cf4fa140c60e39798924716e7ab5443f1cb8c40de197db3dd27dcd2ed`.

The combined command included these scripts:

```sh
node --test \
  apps/admin/scripts/v4-provider-governance-post-lifecycle-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-reload-race-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs \
  apps/admin/scripts/v2-b6-governance-smoke.mjs \
  apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-medication-state-contract.test.mjs \
  services/api/scripts/otp-registration-delivery-contract-smoke.mjs \
  services/api/scripts/v4-onboarding-reject-archive-contract.test.mjs
```

## 3. Exactly scoped implementation commit

Commit `2f30eb3` contains only:

1. `services/api/src/modules/onboarding/persistent-onboarding.service.ts`
2. `services/api/scripts/v4-onboarding-reject-archive-contract.test.mjs`
3. `docs/superpowers/specs/2026-11-09-v4-r29-onboarding-reject-archive-domain-guard.md`
4. `docs/superpowers/plans/2026-11-09-v4-r29-onboarding-reject-archive-domain-guard.md`
5. `docs/testing/CAREPOINT_V4_R29_AUTHENTICATED_UAT_PREPARATION_2026-11-09.md`

Three earlier user-owned modified paths were deliberately **excluded** from staging/commits and left in place: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. They were not opened or edited for this wave.

## 4. Confidence boundary and deferred gates

- **Not verified:** Nest/Prisma transaction rollback, PostgreSQL persistence, service startup, actual signed-in Admin workflows, or production API behavior. A mocked `$transaction` and a source-extracted method cannot establish database atomicity; a mismatched provider rollback must be verified in an approved isolated Node 22/PostgreSQL environment.
- **Not run:** Node 22 installation/dependencies, TypeScript typecheck/build, Flutter analyzer/build/widget tests, authenticated browser UAT, or the separate 52-case live UAT ledger. The source machine used Node v18.19.1, below the repository's Node 22 app requirement.
- **No operations:** no `.env`/secrets, real credentials, live DB writes, V3, existing deployed services, port changes, push, merge, CI cutover, or deployment.
- The authenticated UAT preparation document is a **plan**, not performed evidence. Its Admin lifecycle matrix and four-locale Patient matrix are distinct from this backend source contract and from the 52-case live UAT program.
- `PRIMARY_READY` remains **NOT_ESTABLISHED**. A passing source-contract count must not be reclassified as completed end-to-end clinical UAT.

## 5. Next safe execution steps

1. In an approved isolated Node 22 test environment, run application typecheck/build, a transaction-level missing-provider/class-mismatch test against disposable PostgreSQL fixtures, and verify no provider, credential, governance-history, or onboarding side effects on exceptions.
2. Execute authenticated Admin and Patient checks under the explicit prerequisites and PASS/FAIL/BLOCKED rules in `CAREPOINT_V4_R29_AUTHENTICATED_UAT_PREPARATION_2026-11-09.md`; capture sanitized evidence and stop where fixtures, permissions, or toolchains are unavailable.
3. Resume the separately controlled 52-case live UAT only when all definitions, exact served revisions, authority, synthetic fixtures, and evidence review are available. Do not change the protected release ledger until that workflow is explicitly cleared.

**R30 bounded source-contract gate: PASS. Release gate: OPEN.**
