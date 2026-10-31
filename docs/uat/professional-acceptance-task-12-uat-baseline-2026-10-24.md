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
- [x] Introduce versioned RED→GREEN contract tests and stage Find Care paths for `OTH-H01`/`OTH-I01` in an isolated copy. **Partial:** not all live runner stages or financial adapters are wired.
- [ ] Add authenticated visual and financial probes; never duplicate the backend ledger.
- [ ] Execute all scenarios against a migrated and feature-flagged **V4-only test release**; reconcile and attach evidence links.
- [ ] Merge/publish only after Task 13 CI, backup, rollout and rollback checkpoints.

## 2026-10-24 isolated extension checkpoint

- Copied only the agent's relevant `.cjs` source/test files to `tools/uat-agent-stage/` inside the isolated feature worktree. The active `/opt/carepoint-v4-uat-agent` tree and its historical evidence were untouched.
- First new integration run was **RED 0/3** (missing `OTHER_PROVIDER`/home routes), then **GREEN 10/10** for source routing and the decision/finance consistency contract. The PNG tampering/missing-file regression and real fixture behavior checks subsequently brought the targeted suite to **13/13 GREEN**. These remain isolated tests, not production E2E evidence.
- The new contract requires exact patient/provider agreement, persisted professional decision, financial clearance, server-issued `canStartCare`, invoice/intent/receipt, insurer authorization when applicable, compensation status, audit event and a PNG matching its SHA-256. These are *assertions for future authenticated evidence*, not evidence already obtained.
- The home case can inspect the active catalog without creating a reservation; synthetic booking remains blocked pending verified address/coverage/contact. Unknown and traversal-prone evidence filenames are rejected.
- The full 3 modality × 4 finance × 3 decision-time matrix is **36 NOT EXECUTED** checks. No current row has been promoted to E2E PASS. Real booking decisions, refund callbacks, provider-side UI evidence, time-window gates and all runtime dependencies remain release blockers.

## 2026-10-25 financial and scoped-read checkpoint

- **Ruling:** `compensationStatus` is `null` or one of `PENDING`, `FAILED`, `PARTIAL`, `SUCCEEDED` in the current V4 decision API. The previous test-only `NOT_REQUIRED` and `REFUND_PENDING` strings were invalid and have been removed from the reconciliation fixtures; missing field is distinct from explicit `null`.
- **Ruling:** a 100% insurer authorization has **zero** patient charge. Partial insurance must satisfy exact insurer + patient = invoice total, currency match and exact copay/receipt amounts. A decline after a 70/30 settlement needs two different source jobs (patient refund and insurer authorization release); a single aggregate status cannot certify both.
- **Ruling:** source UAT runs are accepted only if their appointment was created for that UAT run, then patient and professional session tokens are used for owner-scoped, V4-only `GET /bookings/me` and `GET /provider/appointments`. Any discrepant provider/patient association is `FAIL`; missing V4 projections are `BLOCKED`. The new `professional_acceptance_readonly` phase never books, charges, decides, starts care or manufactures a PASS.
- Observed **RED→GREEN**: additional finance tests first failed on zero-copay, mismatched insurer split, incorrect receipt currency, and no-charge decline; missing compensation field and missing two-source compensation were separately RED. After the fixes and scoped-read implementation, targeted staged UAT tests completed **24 PASS / 0 FAIL** on the VPS's Node 18 runtime. These are isolated source tests with controlled mocked GET responses, not authenticated live E2E.
- **Still pending:** a runnable full-agent staging container with all companion modules, actual V4 professional decision and start endpoint calls, external payment/insurer callbacks, clinic/home readiness/time windows, authenticated screenshot set, complete 36-combination UAT ledger, Forgejo gate, V4-only rollout, backups and rollback drill. Historical UAT rows unchanged.

Status: **Task 12 IN PROGRESS — isolated financial+scoped UAT logic 24/24 GREEN; runtime integration and actual V4 E2E evidence pending.**
