# CarePoint V4 — decision packet for 15 policy-dependent negative tests

**State:** RECOMMENDATIONS ONLY / NO USER APPROVAL RECORDED.
**Date:** 2026-11-14. **Target risk ledger:** `docs/testing/v4-negative-regression-inventory.json`.
The original `BLOCKED_POLICY` values must not be changed until policy owners explicitly accept a rule, and real source/role/HTTP UAT evidence is collected.

## Decision A — Transport provider patient disclosure and self-assignment

**Blocked cases:** `TR-NEG-01`, `TR-NEG-03`, `TR-NEG-04`, `TR-NEG-05` (4).

**Option A1 — RECOMMENDED:** keep authenticated, eligible same-mode provider self-accept, but expose **only** an allowlisted pre-assignment DTO: opaque request reference, broad service area, approximate scheduling/urgency tier and minimal needed resources. No patient name/ID, callback number, precise origin or destination, latitude/longitude or identifying free text. After an atomic single-winner, idempotent assignment and fresh credential/role checks, release only the operational detail necessary to the assigned provider. All other providers must lose access immediately.

**Option A2:** dispatch operators assign every job; providers never see an unassigned public board. **Advantage:** simplest patient-data minimization. **Cost:** greater dispatch workload and potentially slower matching.

**Do not approve:** broad preassignment patient/contact/route exposure or UI-only hiding. Current raw API exposure must be assessed, not merely the displayed card.

**Decision owner:** transport operations + privacy/clinical governance.

## Decision B — Dependent context across session refresh

**Blocked cases:** `PAT-NEG-01`, `PAT-NEG-02` (2).

**Option B1 — RECOMMENDED for first safe release:** on access-token refresh/rotation, clear selected dependent context, halt dependent-specific pending requests, clear retained clinical widgets, and demand explicit re-selection of the dependent against current server-side authority before any read or write. Never silently retry a dependent mutation as SELF.

**Option B2:** atomically revalidate dependent authority and transfer the exact selected context from S1 to S2. **Advantage:** smoother user experience. **Cost/risk:** more difficult token/context atomicity, replay and revoked-authority races.

**Decision owner:** Patient product lead + clinical security and RBAC governance.

## Decision C — Questionnaires while viewing a dependent

**Blocked case:** `PAT-NEG-06` (1).

**Option C1 — RECOMMENDED for first safe release:** show an explicit restricted/read-only questionnaire state for dependent context; disable status, no-change and submit actions until first-class delegated authority/version/audit handling is implemented. Never fall back to SELF writes under a dependent banner.

**Option C2:** support first-class dependent questionnaire authoring only after explicit parent/guardian or delegated authority checks, patient-context scoping of reads/writes, independent version/audit history and clinical review.

**Decision owner:** clinical product owner + consent/dependent-data governance.

## Decision D — Refund provider truth, reservation, terminal status and escalation

**Blocked cases:** `FIN-NEG-01`, `FIN-NEG-02`, `FIN-NEG-03`, `FIN-NEG-04`, `FIN-NEG-08`, `FIN-NEG-09`, `FIN-NEG-13`, `FIN-NEG-14` (8).

**Option D1 — RECOMMENDED initial safety policy:** persist an immutable idempotency command and reserve the requested refund capacity **before** any PSP call. A crash, timeout, unknown event, unsigned webhook or disputed PSP result must retain `PENDING`/reserved state. Never issue a new idempotency key for an uncertain previous PSP execution; never release reserve on unverified metadata. Escalate unresolved cases to a documented manual-review queue. Reconcile only against truly authenticated provider evidence and settle once via atomic transaction/unique ledger identity.

**Option D2 — conditional automated recovery:** implement bounded automated lookup/webhook reconciliation **only after** the specific PSP's documented authenticated refund-status API, reference binding, currency/amount fields, idempotency retention, signature checks, out-of-order event semantics, retry/rate limits and terminal states are verified in a safe test account. D2 must fail closed to the D1 manual-review path whenever provider evidence is insufficient.

**Invoice rule recommendation:** preserve the paid payment history when a partial refund is issued; track cumulative refunded amounts separately, and mark the invoice `REFUNDED` only at a policy-approved full captured-amount threshold. Never create a second ledger event from a replay.

**Required numeric/commercial inputs still missing:** actual PSP/provider name and authoritative API contract; retry attempts and backoff; manual escalation/alert threshold; reconciliation operator role, case evidence and settlement sign-off; approval of invoice status presentation. Do not invent defaults or claim the PSP supports retrieval/signing without confirming its contract.

**Decision owner:** finance lead + PSP integration owner + security/compliance.

## Recommended consolidated release choice

**A1 + B1 + C1 + D1, with D2 activated only when provider-specific verification exists.**

This favors explicit user authority, privacy by default, one-time financial operations and conservative recovery. It temporarily adds friction (dependent re-selection, limited questionnaire authoring and manual refund reviews). The alternatives offer smoother workflows but require more implementation and proof.

**No acceptance yet:** all 15 negative cases remain `BLOCKED_POLICY`. Only a named owner with the necessary clinical, privacy or financial authority can approve or reject these recommendations. Acceptance of a policy does not make its negative test PASS: real authenticated HTTP/browser cases and independently reviewed content-addressed evidence remain mandatory.

## Execution mapping after decisions

| Policy group | Negative cases | Evidence required |
| --- | --- | --- |
| Transport | 4 | Two eligible GROUND responders + AIR cross-mode case, race and replay, raw DTO field allowlist, assigned vs unassigned access, credential expiry and revocation |
| Dependent context | 2 | S1→S2 rotation and revoked authority, synthetic canary SELF/D identities, HTTP ownership and Flutter retained-widget invalidation |
| Dependent questionnaire | 1 | Dependent banner vs SELF canary, denied mutation or authorized dependent binding, no wrong-patient audit mutation |
| Refund and PSP | 8 | Payment/ledger transaction boundaries, retained reservation under uncertainty, signed authenticated PSP source, idempotent replay, invoice threshold, escalation evidence |

Do not alter existing V3/V4 installations or test real patients/payments to resolve these decisions.
