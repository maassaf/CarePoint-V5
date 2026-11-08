# V4 Security Audit Filtered Pagination — Design

## Purpose

Prevent an empty Security Audit Stream page after a workspace refresh decreases the number of records matching the active filter. The displayed page number and the sliced event records must be derived from the same filtered count.

## Existing behavior and cause

`SecurityOperations.tsx` keeps `eventPage` in React state, clamps it during `load()` against the unfiltered `workspace.queues.securityEvents.length`, and later renders `paginateItems(filteredEvents,eventPage,pageSize)`. The shared `AdminPagination` component clamps only its displayed page, not the `page` supplied to the slice. Thus a refresh can show page 2/2 while slicing page 3 of twelve matching events, yielding no cards.

## Approaches

1. **Selected — component-local effective page.** Derive `safeEventPage = clampPage(eventPage, filteredEvents.length, pageSize)` after filtering, and pass it to both the event slice and the event pager. This preserves all other administrative pagination behavior, introduces no asynchronous state correction, and keeps the existing ten-per-page and responsive two-column layout.
2. **Shared helper change.** Make `paginateItems` clamp the requested page. This also helps other Admin consumers but changes pagination behavior across many unrelated screens and expands the regression surface.
3. **Effect-based state correction.** Clamp the React state after filtering changes. This could allow a transient inconsistent render before the effect runs.

The component-local approach has the smallest functional scope and is preferred for this change.

## Scope and invariants

- Only `apps/admin/components/SecurityOperations.tsx` and its existing dependency-free source-contract test in `apps/admin/scripts/v4-security-audit-two-column-smoke.mjs` change.
- Keep page size exactly 10 and desktop event grid at two columns; mobile retains one column.
- Preserve the active filter and refresh behavior; do not alter API, permissions, patient data, workflows, deployments, or database state.
- A saved stale state page of 3 with 12 matching events must display the last two events as page 2/2. For 25 matching events, page 3/3 remains valid. Empty filtered results display the existing empty-state message and page 1/1.
- This test is source-only in the current isolated gateway environment (Node 18, no installed Next/React toolchain). Do not claim browser/runtime UAT or supported Node 22 build success from it.

## Acceptance

Extend the existing Node source-contract test before modifying the component; observe RED for missing effective-page bindings. Implement only the component-local derived page and observe GREEN for that test plus the existing security grid/page-size assertions. Independently inspect the final diff and Git status. Retain all pre-existing dirty files unchanged. Commit only the two named files as `NetCTC <netctc@gmail.com>` to the isolated candidate branch; do not push or merge.
