# CarePoint-V4 — approved A1/B1/C1/D1: 15 authenticated negative UAT cases

**Decision authority:** Project user expressly approved **A1 + B1 + C1 + D1** on 2026-11-14. **D2 is disabled until an actual PSP contract is independently attested; D1 must remain its fallback.**
**Prepared against source:** `68132aa48dd02c87d85a428830ae5415910431ef` on `integration/v4-approved-policies-a1-b1-c1-d1-20261114`.
**Case authority:** `docs/testing/v4-negative-regression-inventory.json` and `docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md`.
**All case execution states: NOT_RUN. Clinical and financial UAT PASS = 0. PRIMARY_READY = false.**

The historical 38-case ledger retains 15 `BLOCKED_POLICY` entries and is immutable for its older source candidate `36e92aff1e63195c8146eeabd7abab5c784ee774`. That historical marker is not evidence of missing approval now: the policies are **decided**, but their authenticated integration acceptance is **not yet executed**. Do not rewrite or re-label the older ledger to claim newer source tests as clinical UAT.

## Synthetic-only prerequisites

- Fresh, exact-commit, independently isolated API, Patient mobile/web and Transport Provider clients using a **separate PostgreSQL 16**, Redis, no external PSP/dispatch or live healthcare data, and no V3/V4 shared volumes.
- Test accounts with synthetic, uniquely tagged GROUND provider A, GROUND provider B, AIR provider C, suspended/expired provider, dispatch operator, patient SELF, authorized dependent D, unrelated patient U, guardian, finance operator, admin and an independent reviewer.
- Synthetic canary patient records with deliberately distinct SELF and D measurements/health responses and strict patient ID scoping. Synthetic refund capture of 10,000 minor units, two competing 8,000 refund requests, partial/full refunds, and an in-memory fake PSP that records command counts but **never moves real funds**.
- A signed, provenance-checked API/Flutter bundle SHA from the **actual running service**, not merely a Git ref, build artifact, mocked source test, or different V3/V4 environment.
- Timestamped HTTP requests/responses, raw DTO field allowlists, scoped actor authorization, PostgreSQL snapshots and immutable audit-event references with no real PHI or payments. Record both expected denials and absence of unexpected changes.

## A1 — transport privacy and single-winner assignment (4)

| ID | Synthetic execution | Required PASS evidence | UAT state |
| --- | --- | --- | --- |
| TR-NEG-01 | A/B, from distinct organizations, independently request an unassigned GROUND service; include a suspended/expired responder and an AIR cross-mode responder | Raw response exposes only opaque request reference, coarse area, schedule and necessary equipment; no patient identity, callback, exact address/coordinates or clinical free text; ineligible/wrong-mode principals receive no job | NOT_RUN |
| TR-NEG-03 | B atomically accepts a GROUND request; A refreshes discovery, reads detail, attempts accept and trip mutation | B obtains only assigned operational minimum; A cannot read or change B's request; no identifying data leaks in conflict/authorization responses | NOT_RUN |
| TR-NEG-04 | A and B submit concurrent accept commands and the winner repeats its command | Exactly one durable assignment; losing request denied without PHI; replay produces no duplicate assignment, crew job or dispatch event | NOT_RUN |
| TR-NEG-05 | Under a real authenticated Transport Provider mobile session, compare unassigned discovery card and post-assignment detail | Pre-assignment card contains minimized allowlisted fields only; full operational detail is visible only after verified assignment; revoke/refresh removes stale detail | NOT_RUN |

## B1 — dependent token renewal and identity barriers (2)

| ID | Synthetic execution | Required PASS evidence | UAT state |
| --- | --- | --- | --- |
| PAT-NEG-01 | Guardian selects dependent D in session S1; an authenticated D read hits expired token, S1 rotates to S2 | S2 receives a `DEPENDENT_REVOKED` denial tombstone, not migrated D authority or implicit SELF; retained D clinical widgets are cleared; an explicit SELF/D selection is required before a new patient read | NOT_RUN |
| PAT-NEG-02 | A D-specific clinical mutation receives 401 during S1→S2; verify distinct SELF/D canary values and an in-flight response | No transparent POST replay, no SELF mutation, no wrong-patient D mutation; server denies a stale session/context; valid new mutation requires an explicit, newly authorized selection | NOT_RUN |

## C1 — dependent questionnaire restriction (1)

| ID | Synthetic execution | Required PASS evidence | UAT state |
| --- | --- | --- | --- |
| PAT-NEG-06 | Under D banner, attempt questionnaire status read, no-change action and versioned submit with identifiers that match SELF | Account/Health authoring affordance disabled or restricted; every direct API mutation denied; SELF and D answers/version/audit tables unchanged; SELF questionnaire still accessible only after explicit SELF selection | NOT_RUN |

## D1 — immutable refund reservation and conservative provider truth (8)

| ID | Synthetic execution | Required PASS evidence | UAT state |
| --- | --- | --- | --- |
| FIN-NEG-01 | Persist PENDING then terminate the synthetic worker before provider egress; restart and replay the identical key | Exactly one persisted reservation; no automatic second PSP command; uncertainty remains PENDING and queued for human verification | NOT_RUN |
| FIN-NEG-02 | Fake PSP accepts a command but the client times out before local settlement | Full reserved capacity persists; no new-key reissue, invented FAILED status, or reserve release; a read-only manual review record exists | NOT_RUN |
| FIN-NEG-03 | Fake PSP reports success, settlement transaction fails, later authenticated external provider proof is presented | Exactly one SUCCEEDED refund, ledger debit and invoice increment **only after verified PSP evidence**; if the PSP contract is unavailable, remain PENDING and mark this scenario BLOCKED_PSP_VERIFICATION, not PASS | NOT_RUN |
| FIN-NEG-04 | Provider returns PENDING then success; inject duplicate/out-of-order events | No double settlement or audit inflation; unsigned/unverified events cannot advance the state; confirmed success requires verified PSP contract, otherwise remain PENDING | NOT_RUN |
| FIN-NEG-08 | First refund is partial and second reaches total captured amount | Partial refund preserves PAID invoice history with correct cumulative refunded amount; invoice becomes REFUNDED only at full paid threshold; never exceed captured capacity | NOT_RUN |
| FIN-NEG-09 | Compare explicitly attested permanent PSP failure with timeout/unknown result | Only verified definitive rejection may release the reservation; unknown result remains PENDING. A mock response alone is insufficient to authorize real PSP release | NOT_RUN |
| FIN-NEG-13 | Send unsigned, wrong-currency/amount/provider, duplicate and out-of-order provider events | All untrusted events rejected without settlement/release; verified provider-specific signature/reference binding is mandatory before any terminal update | NOT_RUN |
| FIN-NEG-14 | Reach the D1 manual escalation boundary while PSP outcome remains ambiguous | Immediate human review required; zero automatic PSP reissues or reserve releases; reserved amount stays PENDING until independently verified outcome | NOT_RUN |

**Financial limitation:** The separate `test/v4-d1-postgres-concurrency-20261114` branch contains a source-validated, manual-only PostgreSQL real-database workflow. Its actual database scenarios remain **NOT_RUN** until an authenticated, repo-scoped isolated CI execution completes. Those seven DB scenarios are prerequisite coverage, **not** substitutes for the eight authenticated FIN negative UAT cases.

## Immutable per-case evidence requirements

Each result must attach `caseId`, source and served API/client SHA, unique synthetic subject and service IDs, ISO timestamp, authenticated role and token rotation context (never tokens themselves), HTTP method/path/status plus sanitized raw response, database transaction/ledger references, negative/no-mutation assertions, auditor/reviewer identity, environment isolation proof, and links/hashes to original immutable screenshots or provider evidence. A second independent reviewer must verify real HTTP and clinical/financial boundaries before the ledger transitions.

No case may move to PASS based on source mocks, a green Forgejo compile job, static DTO inspection alone, synthetic PSP success without contractual truth, or a manually created evidence note. All 52 selected clinical UAT cases also remain NOT_RUN. Historical negative inventory stays exactly **38 entries: 15 policy-dependent + 23 policy-independent**.

## Execution and release gates

1. Obtain official Forgejo `CarePoint V4 Validation Lane` **7/7 PASS** on the integrated exact SHA; past green #1371/#1381 validate different commits.
2. Obtain a fresh, isolated, role-authenticated exact-source API/client runtime with no cross-environment ports, volumes, secrets or accounts.
3. Run A1 and B1/C1 independent clinical/security groups with synthetic users; collect raw response and independent UI evidence.
4. Execute D1's manual-only PostgreSQL acceptance against a job-owned service and validate the real DB isolation trace. Do not bypass any remote-execution safety control.
5. Exercise FIN cases with a deterministic test PSP; defer provider-truth-dependent terminal cases until authenticated PSP contract and manual review procedure are verified. D2 remains disabled.
6. Independently review each of the 15 evidence packages, then separately and explicitly update the correct **new exact-SHA** UAT ledger. `PRIMARY_READY` remains false until all required UAT and release gates actually pass.
