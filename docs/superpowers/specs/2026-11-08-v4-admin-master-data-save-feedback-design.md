# Admin Master Data Save Confirmation — Design

**Date:** 2026-11-08

## Intent

After a successful specialty or provider-category create/edit, preserve the existing localized `Saved.` confirmation after catalog refresh. If the refresh fails, display the actual error instead of a false success. Keep initial load and activate/deactivate refresh behavior unchanged.

## Diagnosis

Both Save handlers call `setMessage(t.saved); await load()`. The shared `load` immediately executes `setMessage("")`, so its refresh erases the success. Merely reversing the calls would mask errors because `load` catches refresh failures internally.

## Approaches

1. **Selected: optional success message for refresh.** `load(successMessage = "")` still clears stale messages before fetching, then publishes `successMessage` only on successful catalog loading. Save handlers call `await load(t.saved)` after resetting drafts; initial mount and activate/deactivate call `load()` without argument.
2. Reverse statements (`await load(); setMessage(t.saved)`). Rejected because a refresh error would be overwritten with success.
3. Do not clear messages in `load`. Rejected because initial/toggle refresh would retain stale success/error feedback.

## Behavior and non-goals

- Valid create/edit of either catalog with successful reload displays localized Saved and updated lists.
- Successful mutation but refresh failure shows the refresh error and not Saved; record mutation itself is not undone.
- Initial load and activation toggle clear previous global feedback as before. Existing backend errors remain visible.
- Do not alter translation validation, payloads, authorization redirect, mutation APIs, concurrent-save behavior, or the existing notice layout.

## Constraints and verification

- Only `apps/admin/app/master-data/page.tsx` plus a small standalone Node18 source-contract guard; no new dependencies or `.env`.
- Isolated candidate branch, NetCTC identity, VPS SSH Gateway node `vps-limited` only; preserve dirty/protected files, V3/services, no push/merge/deploy.
- Node18 structural smoke cannot prove React rendering, fetch success and failure behavior, or screen-reader feedback; these require supported Node22/UI UAT.
