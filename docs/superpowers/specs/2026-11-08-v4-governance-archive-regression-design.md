# CarePoint V4 Credential Archive Lifecycle Regression — Design

Date: 2026-11-08
Status: source-reviewed design; **no runtime lifecycle acceptance executed**
Candidate baseline: `da33cb3` on `candidate/v4-ci-admin-otp-catalog-20261107`

## Intent

Ensure every completed Provider/Doctor onboarding decision has a consistent active-queue state and complete, traceable credential/document history in the provider administration profile, without losing distinct historical credentials or bypassing transaction safeguards.

## Established source behavior and risks

In `services/api/src/modules/onboarding/persistent-onboarding.service.ts`, the active list includes `PENDING_REVIEW` and `REQUEST_CHANGES`. Individual credential rejection leads to `REQUEST_CHANGES`, so the application remains actionable. Application approval/rejection can archive credentials and documents and enter terminal `APPROVED`/`REJECTED` states, which disappear from the active list. Profile detail in `admin-provider-administration.module.ts` returns archived credentials, documents, verification records and governance history.

Two safety concerns require dedicated proof before implementation changes:

1. **Missing provider during application rejection:** archival is conditional on an existing provider, yet the application can enter terminal `REJECTED`. Unlike approval, rejection does not source-enforce provider presence before finalizing.
2. **Archive identity collision:** credential lookup matches source ID **or** document ID **or** type+number. Distinct credential submissions may therefore merge into one mutable profile record; document object-key dedup can likewise leave an association unverified.

This is source analysis only. Runtime route wiring, DB constraints, transaction rollback, and UAT are unverified.

## Approaches considered

1. **Static source characterization** — no DB/dependencies, can track intended branches and reveal risks; does not prove transactions, row identities, or document visibility.
2. **Isolated mocked service test with verified TypeScript build and controlled dependency injection** — exercises ordering and failure handling without a real database, but requires a trusted harness and installed compatible runtime.
3. **Disposable Postgres integration/UAT dataset** — verifies actual constraints, uniqueness, object-key references and UI queue-to-profile transitions; requires isolated services, test data, and rollback/cleanup policy.

**Selected sequence:** document the matrix now, then use (2) and (3) when isolated runtime is available. Static source characterization may be added as a diagnostic guard, never as a substitute for persistence or clinical UAT proof.

## Regression matrix

| Case | Trigger | Required observation |
|---|---|---|
| GOV-ARC-01 | Verify individual credential | Application remains active; verification history updated once |
| GOV-ARC-02 | Reject individual credential | Application becomes `REQUEST_CHANGES` and remains active; individual rejection is not terminal application rejection |
| GOV-ARC-03 | Approve complete application | Terminal status excludes queue; each credential and document is linked to provider profile with provenance |
| GOV-ARC-04 | Reject complete application with existing provider | Terminal status excludes queue; rejected evidence and history remain visible in provider profile |
| GOV-ARC-05 | Reject with missing provider | `BLOCKED_POLICY`: no terminal state should silently discard archival responsibility; forward behavior and repair path require approval |
| GOV-ARC-06 | Distinct submissions collide separately on source ID, document ID and type+number; different alternatives select competing archive rows | `BLOCKED_POLICY`: record selected and affected identities; apply approved identity precedence deterministically without overwriting unrelated provenance; isolate provider boundaries |
| GOV-ARC-07 | Documents share objectKey but distinct sources | `BLOCKED_POLICY`: binary reuse only if approved; every intended source-to-credential/document association, ownership and metadata remain independently observable |
| GOV-ARC-08 | Failure injected after each credential, document, verification/history and terminal-status mutation, including late failures, for approval and rejection | In isolated DB compare all affected application/provider/credential/document/verification/history rows and associations to exact pre-operation snapshots; no partial changes; identify nontransactional side effects separately |
| GOV-ARC-09 | Reprocess same source/operation | Idempotent under approved replay identity; a distinct submission or later governance decision must not be mistaken for a replay |
| GOV-ARC-10 | Admin profile read after decision | Authorized admin retrieves source IDs, archived metadata, verification records and governance history, and opens the intended PDF through authenticated retrieval; role/provider-scope denial separately verified |
| GOV-ARC-11 | Archive submission A, then different B with colliding lookup key and changed metadata/verification | A's evidence, provenance and decision history remain reconstructable and unchanged except for approved append-only/versioned updates; B must not silently replace A |
| GOV-ARC-12 | Approve with missing provider | Operation fails without committing application, credential, document, verification or governance-history changes |

## Constraints and decisions deferred

- No mutation of current onboarding decisions, archival matching, provider schemas, production data or historical files in this preparatory phase.
- Missing-provider rejection and credential deduplication are **open policy/data-integrity decisions**. GOV-ARC-05 and identity-dependent GOV-ARC-06/07 remain `BLOCKED_POLICY`, not PASS or implementation failure, until the accountable owner approves a written rule. Source characterization of current behavior must not be accepted as the desired result. The policy must specify forward behavior, durable evidence location, historical reconciliation and measurable acceptance criteria. This phase authorizes no historical repair.
- Existing retention/lifecycle scripts instantiate Prisma, create fixtures or purge rows and **must not run** against the shared VPS environment.
- Node v18.19.1, no local compiled onboarding `dist`, and no verified isolated TypeScript test harness. Existing 12/12 source assertions are diagnostic only.
- Preserve V3, active VPS services, existing dirty `.ci` files and denied release ledger; no `.env`, push, merge or deploy.

## Exit gate

Review agreed database identity and missing-provider policies; provision an isolated compatible runtime/fixture; execute transaction and queue/profile tests with visible evidence; run authenticated role-scoped UAT. Do not mark GOV-ARC cases PASS from source inspection alone.
