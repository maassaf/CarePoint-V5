# CarePoint V4 — R26 Admin Governance Reload Race

## Intent and evidence

The R25 candidate-only fix (`0a04f7a`) removes an application from the Admin credential-review queue after successful terminal approval/rejection. A separate source-supported race remains: an older governance GET started before the action may settle after the action's reconciliation GET and overwrite the newest result, reintroducing stale actionable rows or superseding a newer error/spinner state. This is a conditional source-control-flow weakness, not a reproduced production failure.

## Approaches considered and ruling

1. **Latest-started GET sequence (chosen):** a monotonically increasing `useRef` generation prevents superseded GET results from changing rows, page, error, loading or login redirect. Invalidate pending requests when kind/family props change or the component unmounts. Small, local, no new API or persisted state.
2. AbortController only: reduces traffic but a response already settling or an uncancellable mock can still race; abort alone is not the correctness guard.
3. Long-lived per-ID tombstones: hide processed IDs even if the newest GET returns them, but may conceal legitimate re-review/resubmission and needs version/lifecycle rules beyond this change.

**Ruling:** proceed with option 1 as a reversible candidate-only continuation of the user-approved R25 work. The user repeatedly requested advancement with parallel agents and to defer blockers; no shared branch push or deployment is authorized. Correctness is limited to overlapping request settlement, not stale content returned by the newest request.

## Acceptance behavior

- Every `load()` owns a unique monotonically increasing request generation. Only the currently latest request that has **not been invalidated by effect cleanup** can commit rows, page, error, loading or 401 redirect after asynchronous boundaries.
- Check the generation after awaited `fetch` **and** after awaited `response.json`; stale network rejection/catch/finally may not overwrite newer state.
- A successful terminal `approve`/`reject` POST retains R25 success-only local row removal and starts a new authoritative GET. Earlier GETs cannot resurrect its stale row even when the latest GET fails.
- Current 401 still redirects to login; stale 401 does not. Current GET errors retain the existing localized error and refresh retry.
- Effect cleanup invalidates an outstanding GET on prop scope change/unmount; next valid effect invocation can load normally.
- No change to `request-changes`, credential decisions, note validation, role permissions, document archive, backend, category filters, pagination semantics, localization, or shared Admin navigation.

## Non-goals / known limitations

- Does not solve a newest GET that itself returns stale data from backend eventual consistency.
- Does not guarantee that an action begun in old scope S, completing after switching to scope T **or after unmount**, cannot invoke a future old-closure load. Effect cleanup invalidates already-started GETs but is not an absolute liveness guard against a new load launched by an older pending POST; this lifecycle is a separately tracked edge.
- No credentials, `.env`, live services, V3, Node installation, Docker, push, merge, or deployment; three pre-existing user-owned dirty `.ci`/release-ledger paths remain untouched.
- Node18 dependency-free executable extracted-callback tests are **source/model evidence**, not Next compilation, mounted React, authenticated UAT or persistence verification. All runtime UAT remains **NOT_RUN**.
