# CarePoint V4 Admin Master Data — Latest Refresh Ownership

## Intent

Keep the Admin master-data catalog state and feedback consistent when two `load()` calls overlap (mount, successful specialty/category save, or activation toggle). The most recently **started** refresh owns the catalog rows, feedback, and refresh busy indicator, regardless of completion order. Existing atomic two-catalog validation remains mandatory.

## Alternatives

1. **Selected: component-owned monotonic `useRef` generation.** Advance on each `load`, check immediately after awaited data before committing both catalogs, check catch and finally, and invalidate on unmount/effect cleanup. Minimal change; no shared runtime helper or new dependencies. Source-only guard under Node18 verifies all ownership sites; supported React/Next UAT remains pending.
2. AbortController for both fetches. Rejected for this patch: propagates cancellation through shared request helpers and does not alone guard completion/error state or mutation callsites.
3. Serialize all mutation and refresh operations. Deferred to a separate security/UX-sensitive plan: it changes button availability, edit drafts, and server mutation ordering.

## Contract

- `load(successMessage = "")` captures `++loadGeneration.current` synchronously before setting busy/clearing previous feedback.
- After both GETs return, only the current generation may validate and commit the two lists or `Saved.`. Validation must complete for both lists before either state setter.
- Old fetch failures and old `finally` blocks cannot change current feedback or busy state. Current failures still show their error and release busy.
- `useEffect` cleanup invalidates outstanding loads without resetting the counter; React effect replay starts a new generation. Preserve caller signatures, translations, save/toggle payloads, and default mount/toggle feedback clearing.
- This patch does **not** prevent duplicate saves/toggles, post-submission form edits being erased by a completed mutation, or mutation catch overwriting other messages. Record those separately; don't claim complete transaction serialization.

## Verification

New source-only Node18 guard must fail before the change and pass after; revise the existing clean Saved-feedback smoke to permit the guard while retaining its atomic validation and feedback ordering assertions. Re-run 34 actual helper tests and clean Admin layout smoke. Next/React runtime and authenticated UAT remain NOT_RUN in Node18 environment.

## Safety and risk

Only isolated branch and scoped files; preserve the three pre-existing dirty paths and V3/live services. If newest refresh fails, older successful data is deliberately not committed; previous displayed rows remain with current error. If wrong, an older valid result would otherwise hide the latest failure or overwrite newer rows.
