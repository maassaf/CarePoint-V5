# CarePoint V4 — Task 5, checkpoint A: shared care-start policy

**Date:** 2026-10-23 (Asia/Beirut). **Scope:** isolated feature worktree only. This is a **partial Task 5 checkpoint**, not an active care-start enforcement or rollout.

## Verified

- Pure `evaluateCareStart` returns stable `appointmentId`, `allowed`, and `reason` for `VIDEO_JOIN`, `HOME_ARRIVAL` and `CLINIC_START` without issuing a token or starting care.
- No start is authorized by appointment `CONFIRMED` or an invoice `PAID` alone: pending/null professional acceptance denies; declined denies even when the previous invoice appears cleared; mismatched modality, unavailable modality checks, finance inconsistencies and inactive appointments deny.
- The server-owned flag concept permits preserving the prior flow while disabled, but a `DECLINED` state remains denied. This policy does **not** connect the flag to environment configuration or enable it.
- RED missing-module test observed locally before implementing the policy. Docker Node 22 with no network, read-only filesystem and read-only worktree mount: **7 PASS / 0 FAIL**, case-by-case observed.

## Unfinished — must precede release

1. Injectable authoritative evaluator must reload the appointment/decision/finance facts and independently perform modality/time/consent/readiness checks from trusted stores, not client DTOs. The pure rule's `modalityRequirements` input is **not** an authorization boundary until that wiring exists.
2. `assertCanStartCare`, appointment-list-derived `canStartCare`/reason codes, and V4-only activation flag remain to be implemented and tested.
3. Tasks 6–7 must consume fresh server-side evaluation at token issuance, home arrival, and each clinic start. A cached UI decision must not authorize care.
4. Task 4 full-project typecheck and genuine JWT+Nest+PostgreSQL HTTP e2e gates remain outstanding; isolated HTTP doubles and Task 3 disposable DB tests are not equivalent.
5. No feature has been deployed or enabled on the VPS. V3, protected `main`, active V4 release, and the three recovery tags must remain unchanged.
