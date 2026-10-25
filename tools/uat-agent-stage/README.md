# CarePoint V4 professional-acceptance UAT overlay (Task 12)

**Status:** staged source and automated contract tests only; **not deployed**, no new appointments or payments created, no historical UAT evidence modified.

This directory captures the six relevant source/test files of the pre-existing V4 UAT agent from `/opt/carepoint-v4-uat-agent` on 2026-10-24, plus the new decision/finance/evidence contract and tests. The active agent is a **separate application** with additional dependencies and companion files not contained here. This directory is an overlay/review checkpoint, **not a standalone production or test server**. Integrate only into a separate copy/container after resolving that runtime's imports and versioning.

## Implemented now

- The screenshot filename registry allows exact `OTH-H01-02.png` and `OTH-I01-02.png`, still rejecting unknown steps and filename traversal.
- The existing authenticated Find Care path recognizes `OTHER_PROVIDER` for the new cases and `HOME_VISIT` for the home case; service identity, currency and tariff are still checked against the server catalog and the visible Flutter accessibility card.
- For home visits, catalog discovery is read-only. Booking remains **BLOCKED** until a valid synthetic address, coverage and patient contact context is verified. No guessed address is generated.
- Pure reconciliation differentiates `professionalDecisionStatus`, `financialClearance.cleared`, authoritative `canStartCare` and the **actual** nullable compensation status; cross-checks patient/professional rows, invoice, intent, receipt, insurer authorization, audit event, server start-gate evidence and an existing regular PNG whose bytes match SHA-256. Currency/amount mismatches, fictitious zero-copay card charges, and incomplete two-source insurance compensation fail closed.
- A separate read-only V4 snapshot probe authenticates both actors, checks a run-owned synthetic appointment in both scoped agendas, and records decision/finance/start statuses. The snapshot alone returns `BLOCKED` until independently reconciled financial, audit and visual evidence is available.
- The evidence checker cannot itself prove authentication or an external refund. Callers must supply scoped live responses and authenticated screenshots; **do not synthesize these to manufacture a PASS**.

## Required live matrix (unexecuted)

| Axis | Values |
| --- | --- |
| Modality | Telemedicine, Clinic, Home visit |
| Finance | Card, cash (if supported), insurance 100%, insurance 70/30 |
| Professional outcome | Accept, decline before payment, decline after payment |

The Cartesian test plan contains **36 combinations**, subject to actual product support. They are not marked PASS. In addition, the named regression anchors are `MED-T04`, `MED-C01`, `OTH-C01`, `OTH-H01`, `OTH-I01` with unique synthetic appointments and UAT run IDs. A denial requires a real server refusal (no start) and documented compensation progression, not merely a UI label.

## Run checks

```sh
node --test professional-acceptance-contract.test.cjs professional-acceptance-integration.test.cjs professional-acceptance-fixtures.test.cjs professional-acceptance-snapshot.test.cjs
```

## Release blockers before closing Task 12

1. Execute **new professional decisions** and authoritative start checks in isolated scenario runs for each modality; inspect provider-side screens and all refusal paths. The read-only snapshot is not a substitute.
2. Implement verified synthetic home address and coverage context; never use an arbitrary location.
3. Execute the matrix against **new V4 appointments only**, once the V4-only feature is safely activated through Task 13 release gates. Reconcile live payment/insurance receipts, compensation jobs, decision audit events and authenticated screenshots.
4. Re-run full agent and CarePoint CI in a runnable staging container; missing companion modules here must not be treated as passed.
5. Publish immutable evidence manifests/ledger with HTTP status, screenshot SHA and run-specific IDs. Rows without full proof must remain `BLOCKED` or `FAIL`.

**Preservation:** no runtime service changes, no V3, no `main`, no global Docker prune, no data resets, no active UAT agent updates from this source overlay.
