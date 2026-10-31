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

## Checkpoint B: read-only evaluator built but not activated

The additional `CareStartEligibilityService` reloads its appointment from Prisma and obtains the current finance projection through `ProfessionalDecisionReadService`. It never accepts a client-supplied `cleared` or `accepted` flag. The central policy then checks an explicitly configured V4-only switch, decision state and modality facts. `assertCanStartCare` raises a 409 Conflict on denial.

The current VIDEO_JOIN adapter checks the 15-minute early/60-minute late join window, a live/non-cancelled session, stored consent, and **both** patient and provider readiness. No token is issued by this evaluator; Tasks 6–7 must attach it to the authenticated server-side start boundaries.

**Ruling:** HOME_ARRIVAL and CLINIC_START intentionally return `MODALITY_GATE_NOT_CONNECTED`, even for accepted/paid appointments, because their start-time and actor-specific boundaries have not been fully verified. This is safer than guessing consent/time permission and prematurely authorizing care. Task 7 must replace the denial only after its end-to-end server-side checks exist.

**Ruling:** enforcement requires both `CAREPOINT_DEPLOYMENT_TARGET=v4` and `CAREPOINT_V4_PROFESSIONAL_ACCEPTANCE_ENABLED=true`. Neither variable was enabled in any deployed environment. The default-off behavior preserves previous authorization until explicitly activated by the controlled rollout, while an already recorded `DECLINED` always remains blocked.

### Fresh test output

| Test evidence | Observed | Scope limitation |
| --- | --- | --- |
| Dedicated injectable-service test | **RED**: missing service module, then **GREEN** 1/1 | Uses current class, existing pure policy, and stubbed Prisma/read-projection data; not real JWT or database |
| Aggregated focused professional acceptance suite | **73/73 PASS** in read-only, network-disabled API Node container | 13 test files; excludes separate disposable PostgreSQL integration and full-repository smoke |
| Earlier true PostgreSQL 16 integration | **4 scenarios PASS** | Task 3's disposable database; not a real JWT HTTP test |

### Remaining gates for this task

1. Register/export the provider through the actual Nest module topology, then prove DI resolution.
2. Add fresh authoritative `canStartCare` and reason fields to existing scoped patient/provider read DTOs without breaking transport or archived rows.
3. Connect the VIDEO_JOIN call sites (both display and token generation) in Task 6 and home/clinic workflow boundaries in Task 7; enforce actor authorization there.
4. Build and typecheck the full API on an adequately resourced isolated CI runner and run true JWT+Nest+PostgreSQL end-to-end checks; the previous full-run resource blocker remains unresolved.
5. Do not claim a rollout or completed Task 5 until these contracts are green. The worktree was not deployed, and the feature flag remains disabled everywhere.

## Checkpoint C: agenda projection wired in isolated worktree

The injectable evaluator is now a provider exported by `SchedulingModule`. The existing authenticated and scope-filtered `GET /provider/appointments` and `GET /bookings/me` routes pass their returned appointments to `CareStartEligibilityService.present`, which enriches the records with server-derived `canStartCare` and `careStartReason` without accepting client readiness or financial flags.

`present` batches the financial projection via the existing read service and fetches telehealth session facts using a **single** `findMany` per scoped agenda list. Modality/time/consent/readiness are evaluated against those server facts. For unsupported home and clinic start boundaries, the result remains `false` with `MODALITY_GATE_NOT_CONNECTED`. The service returns an empty list without touching the database.

**TDD evidence:** the changed scoped-agenda contract test failed against the old controller wiring before the implementation. With the new controller wiring, the full set of 13 focused test files completed **73 PASS, 0 FAIL** in the read-only, network-isolated Docker runner. The dedicated evaluator test also passed independently after the batching refactor.

**Still outstanding:** full TypeScript build, real Nest DI bootstrap and authenticated PostgreSQL HTTP E2E; service-level tests use deterministic doubles. Tasks 6–7 still must guard **the actual token issuance and care-start operations** with fresh evaluations. This checkpoint does not authorize deployment, enabling the rollout flag or altering V3, `main` or the active V4 release.
