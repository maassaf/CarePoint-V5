# CarePoint V4 — Tenth-wave implementation plan

Baseline `3ac0772`, same existing isolated V4 candidate. Preserve user-owned dirty files and avoid protected workflows/auth smokes.

## Task 1: Governance review actions

1. Add a new dependency-free source contract under `apps/admin/scripts/` (unique name) asserting Verify/Reject for `PENDING` credentials in `PENDING_REVIEW` and `REQUEST_CHANGES`, no actions after terminal credential states, and that whole-case approval remains restricted to `PENDING_REVIEW`. Demonstrate RED on baseline.
2. Change exactly the conditional around the existing credential action buttons in `apps/admin/components/ProviderGovernanceQueue.tsx`. No backend/BFF/schema/auth changes.
3. Demonstrate GREEN with new and clean governance pagination sources, review independently and commit only those paths.

## Task 2: Patient dependent Add/Edit submission

1. Add a narrow source-contract smoke under `services/api/scripts/` asserting request await occurs before modal success pop, submit busy/guard, failure leaves dialog open and preserves controllers, notification occurs before list refresh, returned pending status controls success copy, and all four locale maps contain new status/feedback keys. Demonstrate RED against unchanged Dart source.
2. Change only `packages/mobile_core/lib/patient_dependents.dart`: handle POST/PATCH inside dialog with guarded async button, retain inputs and inline localized errors on failure, close on success, show localized status acknowledgement before `_load`, prevent overlapping Add modal, display localized enum statuses. Leave authority validation and pending access disabled.
3. Run new and existing clean patient-dependent source/API smokes where they do not import protected paths. Explicitly report Flutter/widget/network UAT NOT_RUN.
4. Independent review checks mounted-context safety, controller disposal, saving-state transitions, no duplicate submission, and no unintended permission changes. Commit only Dart and new test.

## Task 3: Integration

1. Root reruns all 11 previously green source/model checks plus new focused scripts and clean governance smoke; check committed diff and verify three preexisting dirty paths remain excluded.
2. Independent whole-wave review validates implemented scope and English report. Record lab-order authorization policy ambiguity and absent facility assignment model as pending, not as a solved cross-facility defect.
3. No push/deployment, no V3 changes, no live data operations. Node 22 builds, Dart analysis, Flutter widget/UAT, actual PostgreSQL/Nest behavior remain NOT_RUN unless an authorized supported environment becomes available.
