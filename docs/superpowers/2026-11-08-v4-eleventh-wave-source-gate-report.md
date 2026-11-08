# CarePoint V4 — Eleventh Wave Source Gate

Date: 2026-11-08 (Asia/Beirut)

## Scope and baseline

- Isolated linked worktree: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`
- Branch: `candidate/v4-ci-admin-otp-catalog-20261107`
- Baseline before this wave: `bf41064eb8534b634c2085a3731ce388d85d7aea`
- Design/plan: `e7226e9` (`docs/superpowers/specs/2026-11-08-v4-eleventh-wave-masters-transport-design.md`, `docs/superpowers/plans/2026-11-08-v4-eleventh-wave-masters-transport-plan.md`)
- Implementation: `dbd3721` (master-data invariants), `f6bab5b` (patient healthcare-center search picker)
- Scope: isolated source changes and dependency-free Node 18 contracts. No deployed environments, databases, network services, V3, `.env`, or application dependencies were modified.

## Implemented

1. API master-data specialty/provider-category create/update operations now reject an `active` value unless it is a real boolean, rather than interpreting string `"false"` as true. Specialty reparenting follows the proposed parent ancestry with a visited-ID guard and rejects self/descendant/existing-cycle assignments before mutation and success audit.
2. Patient transport healthcare-center selection uses a dedicated searchable modal with the already available query API, localized search prompt (EN/ES/FR/AR), explicit/keyboard search, loading, empty, retry, error, cancel, and safe mounted-state handling. The selected center affects only the chosen origin or destination. Manual entry, address-only locations, saved locations and Ground/Air handling are preserved.

## Evidence (source-only, not runtime UAT)

| Gate | Result | Evidence and limitation |
| --- | --- | --- |
| Master-data TDD RED against previous implementation | EXPECTED RED | 37 behavioral cases, 18 pass / 19 expected failures (16 invalid-active and three ancestry cases). Reconfirmed independently against unmodified committed service source in memory. |
| Master-data TDD GREEN | PASS | `node services/api/scripts/v4-admin-master-data-invariants.test.mjs`: 37/37, exit 0 after commits, Node 18.19.1. |
| Existing Admin master-data source contracts | PASS | Catalog and label tests: 34/34; latest refresh, mutation single-flight and save-feedback source smokes pass. |
| Patient healthcare-picker TDD RED | EXPECTED RED | New source contract failed on unchanged picker because an empty initial catalog prevented opening a searchable dialog. |
| Patient healthcare-picker GREEN | PASS | `node services/api/scripts/v4-transport-healthcare-search-picker-smoke.mjs`: exit 0 after commits, Node 18.19.1. |
| Existing transport source contracts | PASS | `v2-transport-phase5-smoke.mjs` passed, along with implementer-run location-services and map-picker source contracts. |
| Scoped Git review | PASS | Separate exact-path commits; both staged diffs passed `git diff --cached --check`; independent Admin and Transport source reviewers found no blockers within sequential/source scope. |
| Existing user work | PRESERVED | The three unrelated pre-existing modified paths were left unstaged and uncommitted. Restricted `.ci` sources were not inspected. |

## Explicitly unverified and deferred

- **Concurrent specialty reparenting is not safe merely because sequential ancestry checks pass.** Two simultaneous opposing reparent requests can write-skew. A serializable database transaction with a bounded retry policy, or an equivalent shared hierarchy-write lock, and PostgreSQL concurrency tests are required before asserting this invariant under real load.
- The VM test substitutes a fake `BadRequestException` and Prisma/audit collaborators; it does not verify actual Nest HTTP status mapping, Prisma errors, authorization or real transaction behavior.
- The healthcare picker is covered by code-source assertions, **not** a Flutter compile, analyzer, widget test or authenticated rendered UAT. Exercise concurrent inputs, cancellation during requests, errors/retry, selected-endpoint isolation, address-only selection, narrow layouts and EN/ES/FR/AR before release.
- Search uses the existing backend query and still inherits the upstream bounded candidate sets (`take:500`/`take:200` before the final filtered 50). Complete catalog pagination/search remains a separate requirement.
- Environment check: installed Node 18.19.1 and npm 9.2.0 do not meet workspace Node >=22.11/npm >=10; installed Flutter/Dart, candidate workspace dependencies and Prisma tooling were not found in bounded checks. Build/typecheck, real API/DB integration, PostgreSQL concurrency, full UAT and release gates were **NOT RUN**. No installs were attempted.
- Laboratory order mutation scope and credential re-review history remain policy/design tasks; no speculative change was made. Test-data regeneration, live cutover, deployment, main-branch merge and release approval were not attempted.

## Decision

**GO for retaining both commits on the isolated source candidate only. NO-GO for deployment, primary-branch promotion, or declaring CarePoint V4 UAT/release complete.** Continue independent unblocked slices; resolve the database/runtime and domain-policy gates separately, preserving V3 and existing services.
