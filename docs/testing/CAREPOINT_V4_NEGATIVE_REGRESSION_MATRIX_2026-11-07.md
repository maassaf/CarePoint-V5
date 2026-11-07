# CarePoint V4 — Negative Regression Matrix (Security, Clinical Masters, Finance)

**Checkpoint:** 2026-11-07 (Asia/Beirut)
**Source-review baseline:** `476c796f9aad85ef442c600e10e0009846f28592`
**Status:** TEST SPECIFICATIONS ONLY — ZERO EXECUTED CASES
**Release linkage:** `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`

This matrix converts independent read-only source reviews into executable
acceptance intentions. It does **not** record application failures observed in
production, completed integration tests, or UAT approvals. All cases are
unexecuted (`NOT_RUN` or `BLOCKED_POLICY`); IDs must not become `PASS` without a timestamped execution,
exact SHA/environment, expected and observed results, and evidence reference.

## Execution boundary

- Run only on an approved **disposable** Node `>=22.11.0 <25`, npm `>=10`,
  Flutter `3.47.2`, PostgreSQL 16 and test PSP/gateway environment.
- Use synthetic identities, addresses, coordinates, records and amounts;
  never send real patient data to a test provider.
- Preserve the V3 pilot, V4 deployments, production/other-app databases,
  published ports and current Git refs. No rich-data regeneration on a
  shared or unverified database.
- Each newly reproduced defect must first show a genuine behavioral RED
  on the current code, then GREEN after a minimal fix and broader regressions.
  Existing guards and positive controls should remain GREEN at baseline;
  source-regex matches alone cannot prove behavior.
- No live gateway call, PSP refund, DB reset or external publication is
  authorized by this document. Never include `.env` or secrets.

`BLOCKED_POLICY` means not executed because a required business/security/PSP
decision has not been approved. Record the approved policy's reference,
version and exact selected expected result **before** replacing this state
with `NOT_RUN` for execution. Do not accept either of two alternative outcomes
as a passing test without choosing one. Missing runtime infrastructure is a
separate environment blocker for every case.

## Transport patient disclosure — `SEC-01` (provisional P0)

Source trace: `services/api/src/modules/transport/transport.module.ts` at
`173–180`, `289–321`, `473–490`; authenticated `OTHER_PROVIDER` responders
with active family/credentials may discover unassigned same-mode requests;
the current presenter sends identifiable details. The mobile discovery
summary displays name and precise pickup/destination, but not the phone it
receives in the raw JSON. This is **not** anonymous access.

| Case | Synthetic fixture/action | Proposed assertion | State |
| --- | --- | --- | --- |
| TR-NEG-01 | Two eligible GROUND providers A/B in different organizations read one unassigned future GROUND request. | Discovery raw JSON exposes only policy-approved fields; no patient ID/name/phone, callback, or exact address/coordinates before assignment. **Disclosure policy approval required.** | BLOCKED_POLICY |
| TR-NEG-02 | Same request queried by an eligible AIR provider. | GROUND discovery request absent; reverse mode also absent. | NOT_RUN |
| TR-NEG-06 | Query with wrong role, suspended account/category or expired credential (separately recorded fixture for each). | Each unauthorized identity is denied; production-equivalent MFA is independently enforced and recorded. | NOT_RUN |
| TR-NEG-03 | If self-accept remains approved: B accepts; A refreshes discovery, then attempts accept and status mutation. | B receives permitted full operational envelope; A cannot view job, accept succeeds for only one provider, A status is denied without PII in errors. | BLOCKED_POLICY |
| TR-NEG-04 | If self-accept remains approved: A and B accept simultaneously; winner repeats same accept. | Exactly one winner; loser receives conflict/no identifying payload; winner replay idempotent; no duplicate assignment. | BLOCKED_POLICY |
| TR-NEG-05 | Mobile discovery list before and after successful acceptance. | No exact contact/location or patient name in preassignment card; assigned detail shows only policy-permitted values. | BLOCKED_POLICY |

**Disclosure design choice pending:** keep self-accept with a minimized,
purpose-approved discovery DTO (recommended for continuity), or switch to
operations-only assignment. Any coarse geography, assistance/equipment or
availability fields also require explicit minimization approval. No client-only
hiding is sufficient because raw JSON is currently populated.

## Patient context and questionnaires — `SEC-02`, `SEC-06`, `SEC-07`

Source trace: `persistent-auth.service.ts:673–722` rotates session IDs;
`dependents.service.ts:69–96` keys selected context to the old session and
defaults missing context to SELF; Flutter `carepoint_api.dart:1046–1109`
retries authenticated requests. Persistent Health/Questionnaire widgets are
not keyed by dependent context. `questionnaire.service.ts:715–722` binds the
patient by account rather than selected dependent context.

| Case | Synthetic fixture/action | Required assertion | State |
| --- | --- | --- | --- |
| PAT-NEG-01 | Session S1 selects dependent D; a D health read gets 401; refresh yields S2 and retries. | Approved design must select authority-revalidated D continuation **or** fail-closed reselection. Never silently serve SELF under the D banner. | BLOCKED_POLICY |
| PAT-NEG-02 | Same rotation with contextual mutation and distinct SELF/D canary values. | No SELF write or accidental SELF replay; the approved design must specify D-bound continuation versus rejection before mutation. | BLOCKED_POLICY |
| PAT-NEG-03 | D authorization expires/revokes during S1→S2 rotation. | Zero D mutation and no context carry-forward without authority; UI clears pending D actions. | NOT_RUN |
| PAT-NEG-04 | Switch SELF→D→SELF while Health and questionnaire cards remain in an `IndexedStack`. | Previous-person data/actions are invalidated immediately and only current-context data appears. | NOT_RUN |
| PAT-NEG-05 | Delay SELF network response until after switching to D. | Late SELF response cannot repopulate D UI or enable an old questionnaire action. | NOT_RUN |
| PAT-NEG-06 | Under D banner, click questionnaire status/no-changes/update using a SELF-matching code/version/sequence. | Must not mutate SELF silently. Bind to authorized D with identity checks **or** show restricted mode, according to the approved dependent-questionnaire policy. | BLOCKED_POLICY |
| PAT-NEG-07 | Unauthorized account tries to act on another account's dependent using matching questionnaire version/sequence. | Reject cross-account scope; no response/history created. | NOT_RUN |

**Context design choice pending:** atomic authority-revalidated transfer of D
selection to S2, or mandatory fail-closed re-selection after token rotation.
**Questionnaire design choice pending:** first-class authorized dependent
questionnaires, or explicit restricted mode under a dependent context. Silent
SELF fallback is not an acceptable provisional behavior.

## Clinical metric units — `ADM-02` and residual activation path

Source trace: generic `PATCH admin/clinical-metrics/units/:code` calls
`observation.service.ts:updateUnit` and accepts `active:false` without the
active-version guard used by `setUnitActive`. Units are string-referenced from
observation versions; there is no version→unit DB foreign key. Version
activation does not revalidate unit activity.

| Case | Synthetic fixture/action | Required assertion | State |
| --- | --- | --- | --- |
| ADM-NEG-01 | Unit KG is canonical in an ACTIVE observation version; generic PATCH `{active:false,labels:{en:"Changed"}}`. | HTTP 409, `Measurement unit is used by an active observation type version.`, **zero** unit update/partial label change. | NOT_RUN |
| ADM-NEG-02 | KG occurs only in an ACTIVE version's allowedUnitCodes; generic deactivate. | Same 409 and zero update. | NOT_RUN |
| ADM-NEG-03 | Deactivate referenced KG via dedicated status route. | Same 409 and error contract as generic PATCH. | NOT_RUN |
| ADM-NEG-04 | Unreferenced active unit deactivated. | Deactivation succeeds exactly once with expected audit/status. | NOT_RUN |
| ADM-NEG-07 | Labels-only update on a referenced ACTIVE unit. | Labels change and unit stays active; no spurious conflict. | NOT_RUN |
| ADM-NEG-08 | Reactivate an unreferenced inactive unit. | Reactivation succeeds and existing unit code is preserved. | NOT_RUN |
| ADM-NEG-09 | Update a non-existent unit code. | 404 with zero update. | NOT_RUN |
| ADM-NEG-10 | Generic PATCH active has string `"false"`, number `0`, or `null` (separate executions). | Reject each invalid supplied boolean as 400 and write nothing; compare dedicated status route's strict boolean contract. | NOT_RUN |
| ADM-NEG-11 | Generic PATCH omits `active` but supplies valid labels; separately send invalid active with otherwise valid labels. | Omission preserves current activity; invalid mixed payload fails atomically with no partial label update. | NOT_RUN |
| ADM-NEG-05 | Draft version references KG, KG deactivates, then draft version activation requested. | Activation rejects inactive canonical/allowed unit; no ACTIVE version may reference inactive units. | NOT_RUN |
| ADM-NEG-06 | Concurrent version activation and unit deactivation on isolated PostgreSQL. | One path rejects or serializes so the invariant holds after both finish; no half-written labels/status. | NOT_RUN |

Recommended narrow design: a shared active-version guard called by both unit
mutation paths. Race-safe activation and strict generic boolean validation are
related but separate acceptance decisions; do not treat the shared guard alone
as closing them.

## Refund durability and financial consistency — `FIN-01` and adjacent gaps

Source trace: `billing.service.ts:124–161,434–458` creates PENDING before a
PSP call, returns duplicate PENDING without reconciliation, excludes PENDING
from available-refund capacity and updates invoice status unconditionally.
`payment-gateway.service.ts` has create-refund but no authoritative
retrieve-refund method. Historical `slice6-smoke.mjs:105–119` expects partial
refunds to leave an otherwise paid invoice as PAID.

| Case | Synthetic fixture/action | Required assertion | State |
| --- | --- | --- | --- |
| FIN-NEG-01 | Persist PENDING; crash before PSP call; restart new service and replay same idempotency key. | One durable command/reservation, recovery according to PSP's proven idempotency/retrieval contract; no assumed PSP result. | BLOCKED_POLICY |
| FIN-NEG-02 | PSP accepts refund, client times out before local settlement. | Uncertain state remains reserved; retry does not issue a new-key refund or report definite failure. Escalate to bounded reconciliation/manual review per approved policy. | BLOCKED_POLICY |
| FIN-NEG-03 | PSP succeeds, local transaction fails; authoritative reconciliation later succeeds. | One refund SUCCEEDED, exactly one negative ledger row and one invoice aggregate increment, with signed/authorized reconciliation evidence. | BLOCKED_POLICY |
| FIN-NEG-04 | PSP returns PENDING and later terminal success; duplicate callback/reconciliation occurs. | Same command converges once; repeated events leave totals and audit stable. | BLOCKED_POLICY |
| FIN-NEG-05 | Same key replayed with changed amount, payment intent, currency or normalized reason. | Reject mismatched immutable fingerprint before PSP call or mutation; preserve ownership checks. | NOT_RUN |
| FIN-NEG-06 | One unresolved PENDING refund and a different-key request exceed unreserved balance. | Second request rejected; `SUCCEEDED + unresolved reserved <= captured payment` at all times. | NOT_RUN |
| FIN-NEG-07 | Two different-key admissions or same-key admissions execute concurrently on isolated PostgreSQL. | Serializable reservation/admission and unique command identity; no over-refund or duplicate ledger identity. | NOT_RUN |
| FIN-NEG-08 | Refund part of a fully paid invoice, then refund the remaining amount. | Partial case preserves specified PAID/payment history; full amount produces REFUNDED only at approved full threshold, as defined by the adopted invoice status policy. | BLOCKED_POLICY |
| FIN-NEG-09 | Definitive PSP rejection vs timeout/unknown response (separate fixtures). | Only authoritative failure releases reservation; unknown remains reserved and enters bounded recovery/manual-review path. | BLOCKED_POLICY |
| FIN-NEG-10 | Force PostgreSQL serialization conflict P2034 during settlement. | Bounded retry produces once-only ledger/invoice; after retry exhaustion, command stays recoverable without false failure. | NOT_RUN |
| FIN-NEG-11 | Crash after local commit but before HTTP response. | Replay with same key returns same terminal result; invoice, ledger and refund totals unchanged. | NOT_RUN |
| FIN-NEG-12 | Unauthorized or cross-provider duplicate/refund recovery request. | Authorization and provider/payment ownership fail before mutation or PSP access. | NOT_RUN |
| FIN-NEG-13 | Webhook/PSP event is unsigned, mismatched to amount/currency/provider, duplicate or out of order (each independently recorded). | Never settle/release reserve from untrusted event; only authoritative, correctly bound event may advance state. | BLOCKED_POLICY |
| FIN-NEG-14 | Reconciliation retry horizon is exhausted while PSP outcome remains ambiguous. | Enter explicit manual-review/operational escalation; capacity remains reserved until an approved authoritative release/settlement event. Exact limits come from approved PSP policy. | BLOCKED_POLICY |

**PSP decision pending:** confirm authoritative refund lookup/webhook contract,
idempotency retention period, amount/currency fields, and failure semantics.
If lookup is unsupported, use a reserved manual-review path; do not retry with
new keys. Refund/invoice policy must also specify partial versus full status.
Reconciliation approval must also identify the maximum automated retry count,
retry interval, stale-PENDING alert threshold, reviewer role and audit artifact;
the matrix intentionally does not invent these values.

## Evidence and runbook fields

For each actual execution, record: `case_id`, `run_id`, `exact_commit`,
`environment`, `fixture_id` (synthetic only), `tester`, `started_at`,
`finished_at`, `expected`, `observed`, `PASS|FAIL|BLOCKED`,
`evidence_uri`, `failure_issue` and `reviewer`. A status transition from
`NOT_RUN` requires that record; logs/screenshots alone without context do not
constitute UAT approval.

**Current blocker:** the authorized VPS observer has Node 18/npm 9, no
Flutter/PostgreSQL 16 toolchain or compiled API dependencies, and about 12 GiB
disk free (94% used). Source-only checks are possible, but no responsible
runner-backed RED/GREEN or clinical/financial UAT is possible there without
separately approved isolation and capacity.
