# CarePoint-V4 — Forgejo CI rollout / UAT regression (2026-10-09)

## Verified gates

- Dedicated V4 runner ID 10 online; CarePoint-New runner ID 1 online; shared capacity **1**.
- Forgejo runs #115 (checkout/provenance) and #116 (security/lockfile/UAT contracts): **PASS**, branch commit `7f538273`.
- Historical ledger hash: PASS. **84/84 functional UAT** plus **6/6 environment checks**, all historical.
- Current release: `d312f4daadabc20edd412410f4df5ff874801b65`. Historical UAT release: `901d9355d40ab7467a6467c0fae515a1f6db473a`.
- Local evidence for current release (nonauthenticated): `/opt/carepoint-v4/uat-ledger/evidence/V4-READONLY-REGRESSION-20261009-143741.json`: 14/14 endpoints, V4 transport migration + two constraints, ledger integrity. **Current-release authenticated UAT remains PENDING**.

## Workflow activation audit

| Scope | Baseline count |
| --- | ---: |
| Total workflows | 42 |
| Pull request trigger | 34 |
| Push to main trigger | 23 |
| Manual dispatch | 17 |
| Potentially heavy jobs | 15 |
| Unrestricted push triggers | 0 |
| `actions/*` shorthand references | 88 |
| Explicit GitHub action URLs | 2 |

**Do not open PR or merge** until broad PR/main triggers are gated or isolated runner capacity is available. The two new canary workflows run only on their narrow CI branch (or manual dispatch). Never deploy from this lane or execute untrusted contributions with access to the runner's Docker socket.

## Release delta and targeted revalidation

Old UAT source SHA survives in `/opt/carepoint-v4/app/CarePoint-V4.pre-forgejo-20261008-044743`: retain this checkout until source history is archived safely to Forgejo.

Exact Git tree delta (historic UAT to current deployed release): **13 added, 6 changed, 0 removed**. Added: V4 infrastructure scripts, doctor fixture tooling, transport route/destination migration. Modified: V4 CI, UAT document, API package, admin queue and rich dataset smoke scripts.

| Lane | Current-release acceptance to execute |
| --- | --- |
| Identity | UAT-0001..0006; ADM-UAT-001, PAT-UAT-001, DOC-UAT-001 |
| Transport | TRN-UAT-006,007,009,012..019; ADM-UAT-017..021 |
| Doctor | DOC-UAT-002..005,008..011 |
| Admin queues | ADM-UAT-003..008,013..014 |
| Patient/Provider | PAT-UAT-002..019, PRV-UAT-002..012 |
| CI escalation | Node build, Postgres E2E, 4 Flutter applications, deployment contract |

No authenticated current-release UAT was performed during this Forgejo CI bootstrap. Store new UAT evidence separately; never overwrite historical records or mark pending pages PASS.

## Safe order

1. Preserve lightweight canaries and current deploy.
2. Gate heavy PR/main fan-out before opening a PR.
3. Capture authenticated regression evidence per affected domain with exact release SHA.
4. Only after green review promote PR and schedule explicit V4-only deployment.
5. Audit and later retire disconnected V4 runner ID 9 after confirming unused.

## 2026-10-09 — staged legacy PR fanout guard

All **34 existing pull-request workflows / 41 jobs** have received a PR-only fail-closed job condition:

- `push`, `workflow_dispatch`, `schedule` and other pre-existing event behavior remain unchanged.
- On a PR, jobs run only if an authorized maintainer applies the exact **`ci-full`** label **and** the PR head belongs to the same repository (`netctc/CarePoint-V4`).
- Existing PR branch filters are preserved, and the `labeled` event was added alongside `opened`, `synchronize`, `reopened` so applying `ci-full` can start the explicit full suite.
- PRs without that label still create workflow events, but their **legacy jobs skip**. A separate lightweight policy/security/lock/UAT-contract workflow can run for trusted in-repository PRs.
- The new `.ci/forgejo-pr-gate-contract.mjs` protects the entire original workflow content with a SHA-256 inventory stored in `ops/ci/forgejo-pr-gate-manifest.json`. Its positive test and a deliberate mutation negative test both passed.
- All **44 workflows** passed Forgejo Runner schema validation after gating (42 baseline + 2 canaries).
- The `ci-full` label should only be applied to **reviewed and trusted in-repository PRs**. The current runner has access to the Docker socket; don't run code from untrusted forks.

**Remaining important block before merge:** 23 legacy workflows still trigger on pushes to `main`. A merge can therefore create heavy work despite the PR opt-in. Establish separate controlled main-push promotion gating (or isolated runner capacity) before merging. Do not interpret green lightweight CI as completed authenticated UAT or full E2E.

## 2026-10-09 — controlled main-push fanout

The **23 legacy workflows that execute on pushes to `main` (26 jobs)** also now have a fail-closed opt-in guard. They run when a trusted merge/push commit message explicitly contains `[ci-full]`; without this marker, their legacy jobs skip. Existing PR opt-in, scheduled and manual workflows, original job steps, matrix definitions and non-main push behavior remain intact.

The read-only `Forgejo CarePoint V4 Lightweight Gates` is configured to run on every `main` push as the default required baseline (plus trusted same-repository PRs and the CI bootstrap branch). A marker-free main push therefore still receives repository-security, npm lockfile and UAT evidence-contract checks. Full builds and end-to-end suites remain available by explicit trusted marker or labelled PR.

The policy manifest and `.ci/forgejo-pr-gate-contract.mjs` now check **34 PR / 41 jobs plus 23 main-push / 26 jobs**, preserving all original workflow content by SHA-256 reconstruction. Positive and deliberate-tamper tests pass. Forgejo schema validation: **44/44**.

The push-to-main conditions are validated structurally but will not be exercised against actual `main` before a reviewed promotion; until then do not claim main branch activation is production-proven. Keep `main` and V3/V4 deployed releases unchanged in this bootstrap phase.

## 2026-10-09 — Native iOS runner isolation

PR #24 revealed four pending iOS matrix jobs requiring an unavailable **macos-15** runner. Forgejo 15 accepted constant `runs-on` expressions but did not resolve `github.event_name` or `forgejo.event_name` as expected in the runner routing expression; attempting dynamic Ubuntu/macOS selection would therefore be unsafe.

**Resolution staged:** the exact original `ios` job (all four apps, Xcode version, build steps and artifact evidence) has been relocated unchanged into `.github/workflows/mobile-ios-compatibility.yml`, which uses **manual dispatch only** and retains `macos-15`. The original `mobile-native-compatibility.yml` retains the Android build lane with its existing PR/main opt-in controls. The migration is verified by a SHA-256 check of the original iOS job body in `.ci/forgejo-pr-gate-contract.mjs`. Nothing has been omitted, and no iOS build is claimed until a real Mac runner is connected and the separate manual workflow is dispatched.

After isolation, **34 PR workflows contain 40 guarded jobs; 23 main-push workflows contain 25 guarded jobs.** PR validation must confirm no hanging macOS job remains. A real iOS release validation still needs an authorized macOS runner.

## 2026-10-09 — functional contract coverage in lightweight CI

The same required lightweight status context now also executes eight **read-only source contracts**, using the existing runner Node runtime without npm install, external service access, SQL writes or Docker builds: `v2-admin-queue-patient-admin`, `v2-rich-test-data-contract`, `v2-patient-clinical-history-ui`, `v2-transport-provider-split`, `v2-transport-phase5`, `v2-transport-phase17`, `v2-transport-phase29` and `v2-transport-phase30`.

All 8 passed in an isolated local Node.js 22 container (`--network none`, 1 GiB RAM, 1 CPU, read-only repository mount). Their Forgejo CI status is separate and must be checked after publishing. These tests validate implementation contracts rather than exercising a real authenticated user flow or transport database transactions, and do not replace E2E/UAT.

## 2026-10-09 — parallel source-contract expansion and compiled-gate backlog

In isolated, network-disabled Node.js 22 containers (read-only checkout, bounded CPU and memory), independent Admin/Clinical and Transport test batches identified **13 new passing source-only contracts**, bringing the lightweight gate to **21/21 passing functional source contracts**. The first 8 were already present. The added contracts are `v2-admin-provider-administration`, `v2-admin-b6-operations`, `v2-break-glass-surfaces`, and transport phases `6, 8, 9, 10, 14, 16, 20, 21, 25, 28`.

The phase 8 transport contract now checks Android permission instructions in `mobile-native-compatibility.yml` and iOS when-in-use permission instructions in `mobile-ios-compatibility.yml`; the iOS test remains on an actual `macos-15` runner, and its original job remains byte-for-byte preserved. The contract also asserts manual-only scheduling for the iOS lane. This change fixes a source-contract reference broken by the safe iOS workflow split **without relaxing the permission assertions**.

An additional **9 runtime contract tests** were attempted but cannot execute from an unbuilt source-only worktree because the required `services/api/dist/` modules are absent: `v2-clinical-profile`, `v2-clinical-facts`, `v2-observation-engine`, `v2-questionnaire-engine`, `v2-health-profile`, `v2-doctor-snapshot`, `v2-provider-capabilities`, `v2-provider-category-forms` and `v2-provider-workflow`. They are **BLOCKED_ON_BUILD**, not PASS, and must be executed after a pinned, resource-isolated API build; do not downgrade them to static source checks or omit the runtime validation.

A repeat execution of the exact YAML functional test step from the new lightweight workflow in `node:22-bookworm-slim` returned **21/21 PASS**, YAML parse PASS and Bash syntax PASS. The running Forgejo Actions result must be observed separately after the branch update. This lane does not mutate V3/V4 clinical data or deploy source.

## 2026-10-10 — compiled clinical/provider contracts unblocked in isolated workspace

The nine runtime contracts previously blocked by missing `dist/` modules have now been executed against a **fresh compiled copy of branch SHA `e617880a`** in `/opt/carepoint-v4/validation/v4-dist-contracts-20261010/repo`. Package lock was used with `npm ci --ignore-scripts`, installing 456 packages; registry access was permitted **only for dependency retrieval**. The compilation and runtime tests then ran **without network** in CPU/memory-bounded containers. Builds completed in dependency order: `@carepoint/contracts` → `@carepoint/identity` → `@carepoint/security` → `@carepoint/api`. All four returned PASS.

Runtime suite **9/9 PASS**:
`v2-clinical-profile`, `v2-clinical-facts`, `v2-observation-engine`, `v2-questionnaire-engine`, `v2-health-profile`, `v2-doctor-snapshot`, `v2-provider-capabilities`, `v2-provider-category-forms`, `v2-provider-workflow`.

Together with the existing lightweight 21/21 source contracts, the branch now has **30/30 locally validated source/runtime contracts**. This is NOT a claim that the current deployed V4 runtime has been recompiled, redeployed or authenticated-UAT tested.

To retain the additional coverage without heavy PR fanout, `.github/workflows/forgejo-v4-compiled-runtime-manual.yml` provides a **manual-only** reviewed-`main` CI lane. It installs locked dependencies, compiles all four workspaces in dependency order, and executes all nine runtime tests. Its static/schema validation passed; it has **not yet executed in Forgejo Actions**, pending merge and branch governance. No V3/V4 ports, data, or production deployment are affected.

## 2026-10-10 — compiled pipeline verified live in Forgejo (run #357)

The previously unexecuted manual compiled-runtime workflow was exercised **once in actual Forgejo Actions** on an isolated CI proof branch, without changing `main` or deploying V4:

- Forgejo Actions run **#357**: **SUCCESS** (run status 1, job 631 status 1, task 494 status 1), runner ID 10, `ubuntu-24.04`.
- Exact proof commit SHA: `b1d2914557f2cab6288d66efb68d892d7df439f6`.
- Immutable recovery tag: `ci-proof/v4-compiled-runtime-20261010` (annotated tag resolving to that SHA, verified on Forgejo).
- Permanent workflow in this PR remains `workflow_dispatch` **only on reviewed `main`**. The proof branch had a one-time narrow `push` trigger and narrow branch guard; YAML comparison verified that all locked dependency installation, workspace build, and nine runtime-contract commands were **byte-for-byte equivalent** across the two job definitions.
- Compiled runtime contracts were already independently validated 9/9 PASS in a bounded isolated local build on source `e617880a`; the Forgejo proof job for the same compiled suite now has real successful scheduler/build/test status. Do not confuse this with a live deployment or full authenticated UAT.
- A second GET-only authorization-boundary check returned **14/14 HTTP 401** across seven private clinical/admin/transport endpoints on V3 and V4, confirming anonymous requests are rejected without retrieving patient content.
- Machine-readable evidence: `/opt/carepoint-v4/uat-ledger/evidence/V4-FORGEJO-COMPILED-CI-20261009-222221.json`.
- After preserving the proof commit via its tag, the scratch branch can be removed. Keep the annotated tag and evidence in the ledger.

**Remaining activation gate:** Forgejo repository `netctc/CarePoint-V4` still needs a `ci-full` label and a `main` protection rule with the precise lightweight status context. Do not merge PR #24 before these administrative controls are verified. The iOS suite still requires a real macOS runner, and current-release authenticated UAT is still pending.

## 2026-10-10 — 35/35 anonymous runtime and TLS live regression

A reproducible, **GET-only** and PHI-free smoke script is now provided at `.ci/carepoint-v4-readonly-surface-smoke.mjs`. It verifies a strictly allowlisted **35-check matrix**: four API health/ready probes (V3/V4), ten portal-entry probes (including three explicit HTTP 307 redirects to the Admin login route), fourteen HTTP 401 anonymous-denial checks covering seven private clinical/transport/admin API routes per environment, and seven HTTPS V4 public surfaces with TLS verification.

Live VPS execution: **35/35 PASS** with audit evidence `/opt/carepoint-v4/uat-ledger/evidence/V4-35-READONLY-LIVE-CHECKS-20261010-VERIFIED.json`.

The initial provisional result exposed a legitimate `307 Location: /login?next=%2F` redirect on the three Admin entry probes; the contract now requires exactly that safe destination rather than treating an unauthenticated Admin redirect as HTTP 200. A further provisional attempt caught an optional-field assertion bug in the new smoke harness; the final 35/35 success is stored separately without overwriting either provisional report. These harness corrections do not alter the V3/V4 deployments.

The lightweight Forgejo CI checks **only the 35-case static probe manifest** via `--self-test`; it does not reach the VPS from a CI worker or substitute for current-release authenticated UAT. The live probe must run explicitly from the VPS with a new evidence file path. No clinical information is queried beyond status codes on anonymous requests.

**Administrative gate still pending:** The repo has one owner and zero collaborators. Imposing one required third-party review approval before a second reviewer is available could lock out merges. The `ci-full` label and protected-`main` rule must be set using the supported Forgejo UI/API with suitable authorization; avoid direct DB edits. A failed privileged setup attempt was verified to leave no label, rule, or temporary Forgejo token.
