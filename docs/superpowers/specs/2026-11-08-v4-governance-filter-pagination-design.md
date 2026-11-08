# CarePoint V4 Governance Queue Filtered Pagination — Design

## Intent

When administrators search or filter the Provider/Doctor Credential Review Queue, all matching records must remain navigable. After a refresh or a credential decision changes the matching result count, the card list and pager must agree. Search or state filter changes should start at page one, so an administrator sees the earliest match immediately.

## Current behavior and root cause

`ProviderGovernanceQueue.tsx` loads kind/family-scoped applications and clamps page state to that unfiltered count. Its `filtered` collection later applies text search and review state. Cards slice `paginateItems(filtered,page,pageSize)` while `AdminPagination` displays a clamped page derived from `filtered.length`. On page 3, a post-decision shrink to 12 matching records can render zero cards under a visible page 2/2. The search/state inputs currently retain old page state. This is a presentation defect, not evidence of lost or deleted credentials.

## Approaches and decision

1. **Selected: local effective page + filter reset.** Derive `safePage=clampPage(page,filtered.length,pageSize)` in the queue, pass it to cards and pager; set page to 1 in each search/state `onChange`. No shared helper or server behavior changes.
2. **Shared `paginateItems` clamp.** Fixes mismatches across numerous other Admin screens, but changes their behavior unnecessarily and does not separately reset search intent.
3. **Effect-only clamp.** Can briefly render mismatched cards/pager before the effect updates React state and adds an extra render.

The selected approach matches the already source-verified Security Audit Stream fix while keeping scope to governance UI.

## Invariants / non-goals

- Keep pagination size 10 by default and preserve adjustable page sizes, all current filters, credential decisions, expand/collapse, documents, API contracts and RBAC.
- `state="ALL"` remains unchanged. **Do not** hide approved/rejected cases or infer archival persistence; backend lifecycle is separately unverified.
- No new environment variables; preserve V3 and the three existing dirty files; no push, merge or deployment.
- Current isolated environment has Node 18, below project-supported Node 22; source-only tests are not React runtime/browser UAT.

## Acceptance

Add a narrowly scoped Node `node:test` source-contract before product changes. It must initially fail for missing effective-page wiring and missing search/state page resets. Then make only the described component edits and observe GREEN. The relevant existing Admin source smoke scripts must continue passing. Test contract for 25→12 matching records uses effective page 2 and records 11–12; empty results display the existing empty message. Commit under `NetCTC <netctc@gmail.com>` on the isolated candidate only.
