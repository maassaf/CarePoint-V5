# CarePoint V4 Admin Master Data — Single-Flight Mutation and Draft Protection

## Intent

Prevent duplicate and overlapping create/edit/deactivate/reactivate mutations and prevent a pending save from erasing newer unsaved form edits. `load()` already owns its own catalog response generation; mutations run earlier and need an independent guard.

## Approaches

1. **Selected: one synchronous shared mutation lock plus a pending UI state.** Acquire a ref lock after validation/confirmation but before the first await in each of the three mutation handlers. Keep it held through the subsequent refresh, release in `finally`. While pending, hide or disable both catalogs' editing/action controls, displaying localized saving feedback so no newer draft can be entered. Never use React state alone to prevent a double click. Require active component/lifecycle ownership before resetting editors, starting post-mutation refreshes or publishing mutation errors. Minimal initial policy, consistent with existing busy-screen rendering.
2. Keep forms editable and track every editor revision. Rejected for this slice: requires correctly wiring all changes to specialty/category fields, Edit/Cancel/row actions and warning prompts; missing a setter reintroduces draft loss.
3. Per-entity locks permitting parallel writes. Rejected: interdependent catalog mutations and shared feedback would require ordering and ownership reconciliation beyond this patch.

## Behavior and boundaries

- Invalid labels and cancelled deactivation must not acquire a lock; their existing validation/focus/confirm behavior is unchanged.
- Accepted save or toggle acquires the same synchronous lock; a reentrant mutation returns without issuing another API write. Lock is held until its refresh has settled, or the mutation has failed. `finally` always releases it.
- Render a localized saving indicator (EN/ES/FR/AR) and suppress editable/input/edit/cancel/save/toggle controls while pending. Keep existing successful mutation payloads, API methods, `Saved` emitted only by successful refresh, and `load()` generation guards.
- Mark component lifecycle on mount/cleanup so an obsolete mutation continuation cannot reset a draft, publish error or start `load()` after unmount. Cleanup must still allow existing `load()` invalidation. Do not suppress authentication redirect in `request()` or pretend server-accepted writes can be cancelled/rolled back.
- On mutation error, clear pending and show the error with the existing draft available. On success, reset submitted editor as before and use the same refresh call. All operations remain globally single-flight; independent forms are temporarily unavailable during a pending mutation.

## Verification and risks

New focused source contract must fail on current code and pass after guarding all three handlers and UI controls. Update the clean Saved-feedback contract's catch shape to reflect lifecycle guards without weakening earlier request-before-refresh and validation requirements. Execute 34/34 helper tests and existing Admin smokes under Node18. Real React click/reentry, Strict Mode, session and backend mutation UAT remain NOT_RUN. Risk: users cannot prepare another edit during an in-flight save; this is intentional to prevent unsaved-data loss until a future revision-tracking design exists.
