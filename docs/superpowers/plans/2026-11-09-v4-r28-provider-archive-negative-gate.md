# R27 archive negative-test plan

## Evidence and boundary

Planning only; all proposed behavioral tests **NOT_RUN**. No implementation, remote mutation, API/database calls, deployment, or VPS access performed for this plan. Inputs are the exact local `sdd/r27-archive-test-capability.md` and `sdd/r26-archive-gap-trace.md`; their source observations are not newly verified candidate contents. R26 inspected `058297f`; R27 inspected `c6cb1be`. Pin the implementation under test before execution and recheck these assertions if its source differs.

The reports identify a defensive consistency gap, not a demonstrated normal-flow orphan or production evidence-loss incident. Start and submit establish provider presence/class; the schema does not enforce a direct onboarding-to-provider relationship. Reject currently conditionally archives when a provider exists, but updates onboarding outside that conditional and lacks the approval method's class guard (reported service lines 535–594 versus 620–621). Source credentials are not shown to be deleted by this branch.

## Focused contract and fixtures

Use synthetic identifiers and metadata only, no document bytes. Cover both onboarding kinds and both accepted review states (`PENDING_REVIEW`, `REQUEST_CHANGES`). Fixtures have an authorized reviewer, nonempty note, onboarding-owned credentials/documents, and transaction-local provider lookup by onboarding `userId`. Trace collaborator calls and their order; assert transaction writes and post-transaction side effects independently. Make root-client provider lookup/writes fail loudly to detect escaping the transaction.

| Case | Required outcome and assertions |
| --- | --- |
| Missing provider | Transaction lookup returns null. Conflict equivalent to approval; zero archive calls, provider updates, governance-history creates, onboarding updates, session revocations, and success audits. Application stays reviewable; never mark it `REJECTED` before detecting absence. |
| Wrong class | Same user's provider has the opposite class; include both mismatch directions. Same conflict and zero-write/side-effect assertions. No automatic creation, reassignment, or ownership inference. |
| Matching provider control | Real rejection succeeds: archive receives the identical transaction, provider id, loaded credentials, reviewer id; provider/onboarding updates follow existing behavior, and history follows its existing status condition. Revocation/success audit occur only after transaction resolution. This excludes an unconditional-rejection “fix.” |
| Archive throws | Propagate injected failure; no later provider/onboarding/history writes or post-success side effects. Fake transaction proves ordering only, not real rollback of earlier archive writes. |
| Preconditions | Missing/blank note, absent onboarding, invalid review state, and unauthorized reviewer reject before transaction writes. Authorization coverage requires the real permission logic, not a stub. |

## Non-destructive RED → GREEN sequence

1. In a separately authorized test implementation, pin the source revision and add failing expectations for the missing-provider and wrong-class cases above. Preserve matching-provider and archive-failure controls. Run only disconnected fake-dependency tests, without Nest startup or live services.
2. **RED evidence:** capture command, runtime, source revision, test names and assertion failures. Current-source predictions are that missing provider reaches terminal update/post-commit side effects, while mismatched class reaches archive/provider writes. These predictions are not observed failures. Do not weaken assertions to accept the current behavior. A source/loader/harness failure is a blocked test, not meaningful RED.
3. A separately authorized minimal guard change should check missing provider or class mismatch immediately after transaction-local lookup and before any archive/write, using approval-equivalent conflict semantics. This plan does not make that change.
4. **GREEN evidence:** rerun the unchanged negative assertions and all controls against the changed revision. Verify every fixture executed, both mismatch directions and accepted states are covered, no test is skipped, and no real collaborator was reachable. Record exact outcomes; do not infer success from guard text alone.

## Runtime and independent quality boundaries

R27 observed remote Node `18.19.1`, no project dependencies or compiled service, no `.ts` loader, and no `mock.module`; the project requires Node `>=22.11.0 <25`. Node 18 built-ins do **not** execute the actual typed/decorated Nest service or establish PostgreSQL behavior. Local Node `24.22.1` was observed while preparing this document; it does not establish installed/generated project dependencies or upgrade the remote evidence.

Preferred future unit route: supported project toolchain and generated dependencies, import the actual compiled service and instantiate with fake collaborators, without application startup. If Node 18 remains the constraint, an explicitly approved exact-method extraction with fake receiver is only an **extracted-method behavioral simulation**. Disclose stripped types/signature, exception substitutes, permission and archive stubs; do not hand-reimplement the algorithm or label extraction as imported-service coverage. Regex assertions alone cannot prove zero writes.

Independent review must verify that fixtures invoke the tested production method (or accurately disclosed extraction), spies are on actual call paths, assertion failures fail the process, baseline RED is a product-contract failure, and success controls cannot be satisfied by unconditional rejection. Archive stubbing validates orchestration, not metadata preservation, idempotency, ownership consistency, persistence, or encrypted-object availability.

Separately authorized disposable PostgreSQL/Prisma integration is required to prove rollback/atomicity and unchanged persisted review state; helper tests must establish field copying, mixed credential-status mapping, deduplication and ownership. Browser/profile evidence access and bytes/digest checks require separate disposable staging UAT. None are implied by fake-transaction GREEN. Consistency assessment, recovery/backfill and production incidence remain outside scope and **NOT_ASSESSED**.
