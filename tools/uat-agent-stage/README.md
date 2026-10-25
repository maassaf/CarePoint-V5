# CarePoint V4 professional-acceptance UAT overlay (Task 12)

**Status:** staged source and automated contract tests only; **not deployed**, no new appointments or payments created, no historical UAT evidence modified.

This directory contains a review overlay of V4 UAT agent source from `/opt/carepoint-v4-uat-agent`, plus the professional-decision/finance/evidence contracts and tests. It now includes isolated copies of the HTTP entry point, preflight validation and static web form for the new read-only phase. The active agent is a **separate application** with additional dependencies and companion files not contained here. This directory is an overlay/review checkpoint, **not a standalone production or test server**. Integrate only into a separate copy/container after resolving that runtime's imports and versioning.

## Implemented now

- The screenshot filename registry allows exact `OTH-H01-02.png` and `OTH-I01-02.png`, still rejecting unknown steps and filename traversal.
- The existing authenticated Find Care path recognizes `OTHER_PROVIDER` for the new cases and `HOME_VISIT` for the home case; service identity, currency and tariff are still checked against the server catalog and the visible Flutter accessibility card.
- For home visits, catalog discovery is read-only. Booking remains **BLOCKED** until a valid synthetic address, coverage and patient contact context is verified. No guessed address is generated.
- Pure reconciliation differentiates `professionalDecisionStatus`, `financialClearance.cleared`, authoritative `canStartCare` and the **actual** nullable compensation status; cross-checks patient/professional rows, invoice, intent, receipt, insurer authorization, audit event, server start-gate evidence and an existing regular PNG whose bytes match SHA-256. Currency/amount mismatches, fictitious zero-copay card charges, and incomplete two-source insurance compensation fail closed.
- A separate read-only V4 snapshot probe authenticates both actors, checks a run-owned synthetic appointment in both scoped agendas, and records decision/finance/start statuses. The HTTP preflight now rejects sources from another Excel, unfinished runs, unowned appointments, manual fixture IDs, missing actor credentials and any request enabling writes; the staged UI exposes this phase as option 14. The snapshot alone returns `BLOCKED` until independently reconciled financial, audit and visual evidence is available.
- A deterministic 36-case planning matrix enumerates every modality × finance × decision combination, with stable IDs, expected gates, evidence requirements and initial `NOT_RUN`/`UNVERIFIED` states. It is **not** imported into the active UAT agent or represented as 36 executable bookings.
- The evidence checker cannot itself prove authentication or an external refund. Callers must supply scoped live responses and authenticated screenshots; **do not synthesize these to manufacture a PASS**.

## Required live matrix (unexecuted)

| Axis | Values |
| --- | --- |
| Modality | Telemedicine, Clinic, Home visit |
| Finance | Card, cash (if supported), insurance 100%, insurance 70/30 |
| Professional outcome | Accept, decline before payment, decline after payment |

The Cartesian test plan contains **36 combinations**, mechanically checked for unique IDs and full coverage by `professional-acceptance-matrix.cjs`; product support and live evidence remain unverified. They are not marked PASS. In addition, the named regression anchors are `MED-T04`, `MED-C01`, `OTH-C01`, `OTH-H01`, `OTH-I01` with unique synthetic appointments and UAT run IDs. A denial requires a real server refusal (no start) and documented compensation progression, not merely a UI label.

## Run checks

```sh
node --test professional-acceptance-contract.test.cjs professional-acceptance-integration.test.cjs professional-acceptance-fixtures.test.cjs professional-acceptance-snapshot.test.cjs professional-acceptance-interface.test.cjs professional-acceptance-matrix.test.cjs fixtures.test.cjs slot-selector.test.cjs
```

Automated stage result on 2026-10-25: **36 tests PASS, 0 FAIL** (Node 18, V4-only API URL); syntax checks for staged `server.cjs`, `uat-preflight.cjs` and `public/app.js` pass. These do not replace a runnable container and authenticated live UAT.

The read-only phase requires an **existing completed UAT run ID** (not a new booking ID), the matching imported Excel plan and a UAT-owned synthetic appointment for every selected case. Until the Excel contains the named acceptance cases and the new V4 release is activated, this source phase is **not an executable 36-case acceptance**.

## Release blockers before closing Task 12

1. Execute **new professional decisions** and authoritative start checks in isolated scenario runs for each modality; inspect provider-side screens and all refusal paths. The read-only snapshot is not a substitute.
2. Implement verified synthetic home address and coverage context; never use an arbitrary location.
3. Execute the matrix against **new V4 appointments only**, once the V4-only feature is safely activated through Task 13 release gates. Reconcile live payment/insurance receipts, compensation jobs, decision audit events and authenticated screenshots.
4. Re-run full agent and CarePoint CI in a runnable staging container; missing companion modules here must not be treated as passed.
5. Publish immutable evidence manifests/ledger with HTTP status, screenshot SHA and run-specific IDs. Rows without full proof must remain `BLOCKED` or `FAIL`.

**Preservation:** no runtime service changes, no V3, no `main`, no global Docker prune, no data resets, no active UAT agent updates from this source overlay.
