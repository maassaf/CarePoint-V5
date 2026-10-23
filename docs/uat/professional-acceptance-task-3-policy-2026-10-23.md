# CarePoint V4 — Task 3 interim checkpoint: professional decision policy

Date: 2026-10-23. Branch: `feature/v4-professional-acceptance` only.

## Implemented and verified

The pure `evaluateProfessionalDecision` policy is intentionally separated from
the persistence adapter. It accepts **only authoritative transaction snapshots**;
none of its provider, ownership or care-start fields may be taken from a client
payload. It returns `APPLY`, `REPLAY` or a deterministic `DENY` reason.

The 12 automated tests cover assigned active doctor and other provider;
patient/admin denial; unrelated, inactive or role-mismatched providers;
service-provider mismatch; cancelled, completed or already-started visits;
clinical decisions independent from financial booking confirmation; mandatory
decline reason including Arabic text; bounded, non-control-character reason;
invalid replay keys and decisions; exact replay after cancellation; conflicting
or foreign retries; terminal status drift and event/status contradiction.

Observed RED: missing policy module; then two new edge tests failed for
non-string reason and immutable-event/status mismatch. Observed GREEN:
**12/12 policy tests**, **46/46 combined API contracts** (including baseline
finance, insurance, telehealth and migration). Node 22 test runner, isolated
network-disabled read-only container.

## Important: Task 3 is not complete

This checkpoint implements **the decision policy only**. The transactional
`ProfessionalDecisionService`, database ownership re-check, conditional update,
atomic audit, decline cancellation/slot release and compensation enqueue are
the next implementation steps. REST route, common care-start gate, financial
outbox processing, UI, UAT and controlled V4 deployment remain blocked until
their own RED→GREEN tests pass.

No V3 services or data, protected `main`, deployed V4 release or active V4
PostgreSQL were modified by this checkpoint.
