# V4 Admin Master-Data Refresh Integrity — Design

## Intent

Prevent the Admin master-data screen from reporting `Saved.` or replacing current catalog lists with empty arrays when a successful HTTP response is malformed. A real empty catalog (`[]`) is valid; an object, null, a non-array, or an invalid row is not.

## Approaches

1. **Selected: small pure list validator used at the refresh boundary.** Validate both arrays before updating either React state value, and publish success only after validation. Exercise the pure validator with Node 18 tests and strengthen the existing source-only refresh contract. Adds no runtime dependencies and preserves mutation transport behavior.
2. Validate every response in shared `request()`. Rejected: DELETE/mutation endpoints may have success responses without array bodies, so this would conflate unrelated operations.
3. Trust HTTP success and tolerate anything as `[]`. Rejected: silently destroys valid on-screen results and publishes misleading success.

## Behavioral contract

- Introduce `parseMasterDataCatalogList(value, kind)` exported from `apps/admin/lib/master-data-catalog-validation.mjs`, plus matching `d.mts` for TS consumers. `kind` is exactly `specialties` or `provider-categories`.
- Accept empty arrays and arrays of rows with non-empty string `id`, non-empty string `code` (specialties) or `slug` (provider-categories); additional fields are preserved unchanged. Reject nulls, arrays nested as rows, primitives, and missing identifiers. Do not insist on complete translations because existing items might need maintenance.
- Throw a descriptive error on invalid values; do not coerce or mutate source rows.
- In `load(successMessage = "")`, await both requests, validate **both** results before setting either list. Preserve old catalogs on failure, show caught error, and never display `Saved.` on invalid refresh. Do not change save/toggle calls, confirmation ordering, or global request JSON behavior.
- Avoid protected or pre-existing dirty `.ci`/ledger files, deployments, main branch, `.env`, package installations, and new ports. Work only in the existing isolated candidate worktree. Authorship remains NetCTC.

## Evidence and limits

Write a focused Node `node:test` suite that demonstrates the original validator absence (RED) and valid/invalid response behavior (GREEN), and update `apps/admin/scripts/v4-master-data-save-feedback-smoke.mjs` to require validation before publishing success. Run localized label tests, smoke guards, and scoped Git whitespace checks. Node22/Next browser UAT is **NOT_RUN** on Node18 and must not be claimed.

## Risks

A stricter refresh contract can expose malformed legacy/API data as an error rather than silently showing an empty table. That is intended; the user can retry after the upstream problem is fixed. This does not solve concurrent refresh or duplicate mutations.
