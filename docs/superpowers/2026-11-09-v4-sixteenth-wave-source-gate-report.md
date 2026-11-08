# CarePoint V4 — Sixteenth Wave Source Gate

Date: 2026-11-09 (Asia/Beirut)

Branch: `candidate/v4-ci-admin-otp-catalog-20261107`

Workspace: isolated VPS candidate, not V3 or the production deployment
Decision: **GO for isolated candidate review only; NO-GO for release/cutover**

## Executive result

This wave adds evidence-backed safeguards for three independently scoped areas: Patient Find Care quick actions; targeted clinical-order read privacy; and administrative professional-detail refresh after credential review. The high-priority clinical-order defect was reproduced with source-method tests before the one-site correction. This report does **not** certify authenticated UI behavior or integrated database/security controls.

| Area | Change | Source verification | Integration/UI status |
|---|---|---|---|
| Patient Find Care | New contract tests distinguish Home communications from Find Care, preserve transport and availability actions, check responsive layout | **5/5 PASS** Node18; deliberate localization-literal mutation rejected; independent patch review APPROVED | Flutter rendering/navigation/UAT pending |
| Clinical-order target read | Foreign provider order requires an actual treatment relationship or consent; a separate same-patient authored order is insufficient | **RED 5/7, then GREEN 7/7** Node18 actual-method VM; independent security review APPROVED | NestJS/Prisma/Postgres/authenticated UAT pending |
| Admin professional detail | Header Refresh reloads list plus selected detail without clearing unsaved drafts; rejects late response for a different selected provider | **RED 1/5, then GREEN 5/5** Node18 actual-source VM; existing governance **8/8 PASS**; independent patch review APPROVED | React/browser UAT pending |

All tests are source/model checks under Node `v18.19.1`. The repository requires Node `>=22.11`; a full dependency-backed compile and integration suite was not run on the restricted VPS. Mocked medical data are synthetic and do not establish live PHI safety or deployment parity.

## Scoped commit ledger

1. `7a339ae` — Patient Find Care source-regression spec and plan.
2. `ffd53d5` — Clinical-order read-isolation spec and plan.
3. `a0d3eaa` — Patient Find Care quick-action contract tests.
4. `3ef54e9` — Admin professional-detail Refresh spec and plan.
5. `0294ce1` — Targeted clinical-order authorization correction and regression tests.
6. `0f1a0aa` — Admin selected-detail Refresh fix and regression tests, after independent review.

All changes are local to the isolated candidate. No push, merge, deployment, database write, container operation, or VPS service restart was performed.

## Security finding and precise fix

Before the change, `OrdersService.orderAccessBasis` accepted `OWN_AUTHORSHIP` from a patient-wide helper even when the provider did not author the **requested** order. A doctor or other provider who authored a different order for the same patient could therefore retrieve a foreign provider's order by known ID without an active treatment relationship or applicable consent. The source-level reproduction failed as expected for both provider roles before the change.

The correction keeps direct authorship of the requested order, patient-self access, valid treatment relationship, and valid versioned consent. It rejects patient-wide `OWN_AUTHORSHIP` as a basis for reading someone else's target order. The test checks denial before `presentOrder`/decryption and before successful-read audit, plus a separate patient-list filter invariant. FHIR read wrappers were inspected as consumers of the guarded `getOrder` method. External ingress and real authentication were **not** exercised.

### Release blocker: cross-provider laboratory writes

`enterLabResult` and `validateLabResult` can permit an actor with laboratory capabilities to mutate a foreign provider's order/result, then invoke `getOrder`. After the stricter read guard, that actor may receive HTTP 403 **after the result mutation was committed** if no treatment relationship or consent authorizes reading the target order. This post-mutation error is a potentially misleading operational contract, not resolved by this narrow read fix.

**Required separate decision:** define whether lab-capability actors are entitled to a bounded post-write acknowledgement or whether the mutation requires the same target-order read authorization. Whichever policy is chosen needs tests for mutation atomicity, status, audit, response payload, and cross-provider privacy. Do not grant broader order-read access merely to suppress the 403. Keep this item **OPEN / release-blocking**.

## Remaining gaps, not waived

1. Run supported Node22/Prisma/NestJS/PostgreSQL build and service integration in an isolated authorized environment, including negative cross-provider clinical-order/FHIR cases.
2. Complete authenticated, page-by-page UAT: Patient Find Care in Flutter; Admin professional center in Doctors, Providers and Transport Providers; verify saved documents, draft preservation, late responses and error messages.
3. Resolve laboratory cross-provider write/response policy before any release certification.
4. The Patient family-add read-only reconnaissance encountered a gateway permission denial and was stopped without bypass. Validate with properly authorized access later.
5. Automatic sibling invalidation after credential queue decisions is deferred; the Admin correction provides an **explicit Refresh** action, not automatic queue-to-center synchronization.
6. Keep the existing full release gate and any `52/52` claim unapproved until fresh live evidence exists. Synthetic data regeneration remains a separate authorized phase; none was performed here.

## Change-control and preservation

- Operations used the configured **VPS SSH Gateway** (`vps-limited`) against the isolated candidate workspace.
- Exactly three pre-existing dirty paths were preserved without inspecting their contents: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.
- No `.ci` contents, secrets, `.env` files, protected workflow, or forbidden Admin auth smoke were read. No cross-project origin, V3, production data, or external credentials were altered.
- New regression tests are not substitutes for browser captures, connected DB evidence, medical/financial UAT, or a release authorization.

## Final disposition

**Candidate code: reviewable with isolated source evidence. Release: blocked** by absent integration/UI evidence and unresolved laboratory write/read semantics. Owners should track these blockers in the existing release ledger through its authorized maintenance process, without overwriting the user's dirty ledger state.
