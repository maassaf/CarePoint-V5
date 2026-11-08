# V4 Patient Home Refresh Ownership — Design

## Intent

Ensure an older dashboard request cannot overwrite appointments/reminders/catalog or clear loading/error state after a newer refresh has started. Multiple `_load()` calls are possible through initialization, pull-to-refresh, retry, and returning from reminder editing.

## Approaches

1. **Selected: monotonic request generation.** Only the most recently started `_load()` may commit its success, error, or final loading state. No API changes or cancel tokens.
2. Ignore refresh while another load is pending. Rejected: users would be unable to retry/refresh a stuck initial batch and refresh indicators might complete without an actual new fetch.
3. Rewrite all async dashboard work into a new coordinator. Rejected: broader risk to clinical screens with no Flutter runtime here.

## Behavior

- Private integer `_loadGeneration = 0` on dashboard State. At each `_load` entry, return if unmounted, increment generation, capture it locally, then reset readiness/loading/error exactly as before.
- After awaited initial API batch, before changing any appointments/reminders/catalog/selected metric/ready state, require `mounted && generation == _loadGeneration`.
- In `catch` and `finally`, permit state changes only if still mounted and generation is current. The previous request may finish silently without changing the latest refresh status.
- Keep the unconditional Open Visits CTA, existing `Future.wait` dependencies, four locales, snapshot readiness semantics, and measurement loading behavior. Chart-history concurrency is separate pending work.
- Node18 can exercise only a focused source/model guard. Flutter analysis, widget and authenticated API UAT remain NOT_RUN.

## Risks

The last refresh intentionally owns the screen even if an older refresh eventually succeeds. The newer failure therefore stays visible instead of showing potentially stale appointments. A future independent change may give observation history requests their own generation guard.
