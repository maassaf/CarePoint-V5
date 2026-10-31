# CarePoint V4 — Task 6 telehealth gate: isolated checkpoint

**Date:** 2026-10-23 (Asia/Beirut). **Environment:** isolated `feature/v4-professional-acceptance` worktree; no live activation.

## Server changes

- `TelehealthModule` imports `SchedulingModule` and injects its exported `CareStartEligibilityService` into `TelehealthService`.
- Every normal confirmed-session panel view calls `evaluate(appointmentId, 'VIDEO_JOIN')` and returns the authoritative `careStartReason`; `canJoin` requires its positive decision as well as the existing financial, window, consent and participant checks.
- The LiveKit `join()` endpoint calls `assertCanStartCare(appointmentId, 'VIDEO_JOIN')` **after participant authorization and current session checks but immediately before session-key access and token issuance**. A previously displayed `canJoin=true` is not trusted.
- Provisional `REQUESTED` booking status remains read-only: `canJoin=false`, `careStartReason=APPOINTMENT_NOT_CONFIRMED`, no room/token creation.
- Existing five-minute token TTL, E2EE envelope, consent, readiness, session closure, actor checks and audit calls have been retained.

## TDD evidence

`services/api/test/professional-decision-telehealth.test.mjs` uses deterministic isolated doubles and verifies:

1. With a financially cleared appointment but an unaccepted professional decision, the panel reports `canJoin=false`.
2. The LiveKit token provider is not called when the server gate denies issuance.
3. Acceptance changing from allowed on the rendered panel to denied before `join` blocks the token despite the stale panel state.
4. Freshly permitted issuance returns the provider token and logs a fresh `VIDEO_JOIN` assertion call.

The new test was observed **RED** against the old service and **GREEN (1/1)** after integration. The combined isolated read-only, network-disabled Node test run over **14 files** completed **74 PASS / 0 FAIL**.

## Release blockers and known limits

- This is a controlled service-level checkpoint. No full-project `tsc`, real Nest+JWT+PostgreSQL HTTP scenario, LiveKit sandbox call, persisted terminal session audit, or complete Flutter panel UAT has been certified yet.
- Gate evaluation and token issuance are separate operations; authorization changes during that small interval are not atomically locked to LiveKit token creation. Complete the revoke/invalid-token race and webhook audit tests before claiming Task 6 end-to-end complete.
- Actual clinic/home entrypoints remain fail-closed until Task 7. The V4-only rollout flag remains disabled, and no V3, protected `main`, `Entorno-V4`, database or active release was changed.
