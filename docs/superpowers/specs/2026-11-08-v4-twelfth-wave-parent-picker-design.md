# CarePoint V4 — Twelfth Wave Specialty Parent Picker Design

Date: 2026-11-08

## Intent

Make the Admin specialty parent selector compatible with the server-side ancestry guard committed in `dbd3721`: show valid parents, preserve legitimate catalog options, and give an explicit correction path when an existing parent becomes invalid.

## Observed current behavior

`apps/admin/app/master-data/page.tsx` excludes only the edited specialty itself, offers descendants/corrupt rows as parents, and sends `parentId` unchanged. The API already rejects sequential cycles, but selecting an invalid suggestion wastes work and obscures hierarchy errors. The specialty list endpoint returns the full catalog, including inactive rows.

## Approaches considered

1. Keep the UI unchanged and rely on server errors. Smallest code change, but a known misleading dropdown persists.
2. **Chosen:** pure client-side eligibility helper plus a guarded selection state and an explicit invalid-parent warning. Uses data already loaded; no endpoint, schema or permission changes.
3. Add a dedicated server-side filtered endpoint. Duplicates hierarchy semantics and introduces a new request and authorization surface without need.

## Behavior

- In create mode, permit any parent with a complete, acyclic ancestry, including inactive specialties. In edit mode, additionally exclude self, all descendants of the edited specialty, corrupt-cycle descendants, missing-ancestor descendants, malformed parent links and ambiguous duplicate IDs.
- Preserve original row objects and their order; never mutate the catalog or silently reparent existing records.
- Root (blank) remains a valid choice. If a saved `parentId` is no longer eligible, preserve it as a **disabled selected option** with a localized EN/ES/FR/AR warning. Save is blocked with the same warning until an administrator explicitly chooses an eligible parent or root.
- The API remains authoritative for races or stale catalogs, and its existing error handling remains visible.
- Preserve provider-category catalog behavior, translations and other master-data workflows; no `.env`, dependencies or new backend routes.

## Constraints and tradeoffs

- This is an isolated source-only patch. Node 18 can run a dependency-free JavaScript behavior test, but Node 22/React DOM and authenticated UAT are not available in this worktree.
- The previous high-severity concurrent specialty reparent write-skew remains a separate PostgreSQL release gate. The UI does not claim to enforce database concurrency safety.
- A corrupt or incomplete catalog can hide options; explicit invalid-selection feedback is preferable to offering an unsafe parent. Temporary fetch failures retain current error handling.

## Acceptance

Pure helper behavioral tests cover roots, create/edit, deep descendants, inactive parents, unrelated siblings, cycles, missing references, duplicate IDs, malformed links, frozen rows, ordering and long ancestry. A narrow UI source-wiring check confirms use of the helper and a blocked submit for an invalid selected parent. Existing clean master-data catalog, label and mutation smokes remain green. Real Next.js compile, React interactions and HTTP are marked NOT_RUN until supported tools exist.
