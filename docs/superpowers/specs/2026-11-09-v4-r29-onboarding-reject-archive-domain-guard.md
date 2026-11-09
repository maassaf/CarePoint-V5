# R29 Onboarding Rejection Archive Domain Guard — Design

**Intent.** A provider onboarding application must never be marked rejected by Admin while its associated credential archive is silently skipped or applied to the wrong provider class. The historical credential evidence should remain auditable in the provider domain on valid rejection.

**Verified baseline.** CarePoint-V4 isolated candidate at `771cff1`, branch `candidate/v4-ci-admin-otp-catalog-20261107`. In `services/api/src/modules/onboarding/persistent-onboarding.service.ts`, `reject` looks up the provider in its transaction by `record.userId`. A missing provider skips archive/provider update but still marks onboarding rejected. A provider whose `class` differs from `record.kind` is not rejected by the existing conditional and can receive archive/status writes. In contrast `approve` already rejects absent/mismatching provider with `ConflictException("Provider domain does not match onboarding.")`. Registration creates provider.class and onboarding.kind from the same `DOCTOR | OTHER_PROVIDER` value; transport category/family is not a separate provider class.

## Approaches and decision

1. **Full Nest/Prisma integration first.** Strongest runtime confidence, but incompatible with this isolated candidate's Node 18 and absent dependencies/compiled service. Keep as a later release gate.
2. **Text-only marker check.** Cheap but can pass when archive is skipped or the error is thrown after writes. Rejected as insufficient acceptance.
3. **Exact-method extracted behavior with fake collaborators, followed by a minimal guard.** Chosen bounded source correction. It executes the actual rejection method body after removing only its typed signature, without rewrites or real DB/network. It can establish observable orchestration RED/GREEN and wrong-class protection, but **not** Nest runtime, Prisma rollback or document persistence.

This decision is within the previously approved autonomous source-only candidate workflow. It is provisional until independent code review and real integration/UAT. Never deploy based solely on this gate.

## Functional contract

- A missing provider or a provider with `provider.class !== record.kind` must throw the *existing approval-equivalent* conflict message inside rejection's transaction, before archive or any provider/governance/onboarding mutation.
- Do not infer ownership from a category, transport family, reviewer role, or mutable name. Do not synthesize, reclassify or relink a provider.
- A matching provider must continue to archive source credentials/document metadata under the same transaction collaborator and reviewer account, update provider/onboarding status, write status history only when status changes, revoke sessions and audit success after transaction resolves.
- Existing validation remains: reviewer permission, note, onboarding existence and `PENDING_REVIEW`/`REQUEST_CHANGES` states. Error paths must not emit success audit or session revocation.
- No credential state remapping, document copy/ownership helper, approve, patient, transport, API route, UI, schema, seed, `.env`, or deployment change is authorized.

## Acceptance and explicit non-goals

Use 8 missing/mismatched negative fixtures (two kinds × two accepted states × two failure modes), 8 matching/archive-error controls, already-rejected history control, precondition tests, an **in-memory** direct-guard-removal mutation after GREEN, and current 70 source tests. The initial test run must actually fail on the baseline due to missing conflict/unsafe writes (not source extraction). Exposed collaborators are synthetic, never connected to real services. Each mutation must prove that it changed the *in-memory source string extracted from the actual current file*; it must trigger unchanged behavioral assertions, never mutate a disk file or count loader/anchor failure as RED.

**Deferred:** supported Node22 import/build/typecheck, disposable PostgreSQL transaction rollback, document metadata/object ownership/dedup, postcommit revoke/audit handling, and authenticated UAT. The separate 52/52 live UAT ledger remains unchanged and `PRIMARY_READY` not established.

## Safety

Use exclusively VPS SSH Gateway node `vps-limited` for remote operations and only isolated candidate files. Keep the three existing user-dirty `.ci`/release-ledger files unopened/unstaged. No V3, production DB/API, Docker, installations, pushes, merges or deployments. Root alone commits after independent review.
