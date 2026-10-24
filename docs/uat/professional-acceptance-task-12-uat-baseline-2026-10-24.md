# CarePoint V4 — Task 12 UAT agent baseline and evidence matrix

Date: 2026-10-24

Source under inspection (read-only): `/opt/carepoint-v4-uat-agent` on the V4 VPS. This is the **currently running agent source**, outside the isolated application worktree. No historical runs, screenshots, fixtures, databases, ports or agent services were modified.

Feature source commit to test: `503fd6b3da2027f02dfada08ab96db9f23cd6a6f` on `feature/v4-professional-acceptance` (Forgejo). This source is **not** yet the V4 deployed release. These are prospective tests and must not be represented as passed end-to-end.

## Verified gap before any runner change

`fixtures.cjs` defines `getModality`: case IDs ending `-C01` resolve to clinic, `-H01` to home and `OTH-I01` to clinic. This resolves intended modality but is not a visual execution route.

`carepoint-visual-e2e.cjs` has an explicit allowlist in `safeEvidenceName`:

- Supports `MED-T01`, `MED-T02`, `MED-T03`, `MED-T04`, `MED-T05`, `MED-T06`, `MED-C01`, `OTH-C01` with specific step suffixes.
- Does **not** include `OTH-H01` or `OTH-I01`, so it cannot certify screenshots for those cases.
- Does not reference `professionalDecisionStatus`, `compensationStatus` or `canStartCare` in the verified source snapshot.

`fixtures.test.cjs` exercises synthetic `MED-T01` appointment/payment lifecycle and read-only opt-out; it does not cover professional acceptance/rejection or mixed insurance compensation.

**Observed RED preflight (read-only, Node.js against the live agent's source):**

```text
EXPECTED_RED_EXIT_CODE 1
UAT_VISUAL_CONTRACT_RED {"required":["OTH-H01","OTH-I01"],"missing":["OTH-H01","OTH-I01"],"professionalDecision":false,"careStart":false,"compensation":false}
```

This is an intentionally failing source-contract check, **not** an E2E scenario execution or a changed historical ledger row.

**Gate:** All newly required professional acceptance UAT scenarios remain **NOT RUN / BLOCKED**, even if historical payment-only runs were marked PASS. Do not mutate or reinterpret those historical results.

## Required scenario matrix and evidence

| Case | Modality | Finance | Professional action | Start gate | Required reconciliation |
| --- | --- | --- | --- | --- | --- |
| MED-T04 | Telemedicine | Card paid | PENDING → ACCEPTED | Deny before acceptance; later allow only after consent, readiness and server eligibility | Invoice, intent, receipt, decision event, token attempt, screenshot |
| MED-C01 | Clinic | Card paid | PENDING → ACCEPTED | Clinic start denied before acceptance and outside time window | Appointment, service, invoice, receipt, event, gate HTTP and screenshot |
| OTH-C01 | Clinic, other provider | Card paid | PENDING → ACCEPTED | Provider clinic start blocked until authorized | Assigned provider, event, payment ledger and screenshot |
| OTH-H01 | Home care | Card paid | PENDING → ACCEPTED | Arrival denied before decision/financial readiness/location verification | Validated location/contact, appointment, arrival gate, audit and screenshot |
| OTH-I01 | Clinic, other provider | Insurance 100% | PENDING → ACCEPTED | Start blocked until both professional and insurer clearance | Insurer decision, zero patient charge, invoice, event, screenshot |
| OTH-I01 variant | Clinic, other provider | Insurance 70/30 | DECLINED after clearing | No care start; compensation must reconcile **both** insurer and patient shares | Original coverage, patient paid, two compensation outcomes, invoice, audit and screenshot |
| Cross-modality negative | Video/clinic/home | Payment before decision | DECLINED, concurrent retry | Never issue access; one decision and one compensation per component | Idempotency key, 409 conflict, event count, refunds and ledger |

## Evidence contract before PASS

For every run: unique run ID, release SHA and feature flags; distinct synthetic appointment/service/provider/patient IDs; UTC event timestamps; authenticated patient and professional HTTP requests; invoice and all payment/insurance identifiers; persisted professional decision and actor; applicable care-start HTTP verdict and server reason; and a real screenshot showing the exact row/appointment with its digest and timestamp.

1. **PASS** only when UI, HTTP, database/audit trail and financial documents agree on appointment ID, currency, amounts, states and time order.
2. **FAIL** for a proven contradictory state: an unauthorized start, duplicate refund, wrong service/patient, mismatched financial totals, or forged/unrelated screenshot.
3. **BLOCKED** for missing credentials, pending simulation, no accessible screenshot, unready environment, unconfirmed insurer callback or missing evidence. Never infer PASS from a partial API result.
4. Record denied clinical access as successful *negative testing* only if the actual deny response, event/audit and appropriate UI screenshot are all captured and linked.
5. Keep the original historical test ledger immutable. New case versions append new run IDs and explicitly associate their evidence with the release SHA.

## Implementation sequence and current status

- [x] Locate actual agent root and read fixture, visual and test sources without writes.
- [x] Identify missing visual allowlist and acceptance/compensation assertions.
- [x] Run a read-only RED probe demonstrating missing `OTH-H01`/`OTH-I01` visual support and absent professional/finance gate assertions.
- [ ] Introduce versioned RED contract tests and then GREEN runner changes for all required cases, in an isolated copy of the agent code.
- [ ] Add authenticated visual and financial probes; never duplicate the backend ledger.
- [ ] Execute all scenarios against a migrated and feature-flagged **V4-only test release**; reconcile and attach evidence links.
- [ ] Merge/publish only after Task 13 CI, backup, rollout and rollback checkpoints.

Status: **Task 12 IN PROGRESS — baseline complete; executable UAT extension and runtime evidence pending.**
