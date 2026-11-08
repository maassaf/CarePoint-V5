# CarePoint V4 Sixteenth Wave: Administrative Detail Refresh Design

Status: draft for root review; not authorization to implement, commit, deploy, or claim browser acceptance.

## Intent

When an administrator has already opened a professional's Manage detail and subsequently approves that professional in the Credential Review queue, the administration center's explicit header Refresh must retrieve the current list and the open professional's current credentials/documents. Refresh must not erase unsaved administrative form edits.

This is a small UI-state repair, not an archival repair. Recon at candidate HEAD `ffc91f2efd221fd72a5718a01f58c6cbf480a63d` found that approval already archives credentials/documents transactionally and removes terminal cases from the queue's backend query. No change to that behavior is proposed.

## Observed behavior and evidence

In `apps/admin/components/ProfessionalAdministrationCenter.tsx`:

- Line 38 stores the selected detail independently from the list.
- Lines 50–58 implement `load()`, which updates list rows, total and page, not selected detail.
- Lines 61–67 implement `open()`, which fetches detail but also initializes profile, account/provider status and reason drafts.
- Line 123 wires the explicit header Refresh to `load()` only.
- Lines 149 onward render the independently cached detail, including its credential/document list.

The queue and administration center are separate siblings on Doctors, Providers and Transport Providers pages. Queue decisions do not invalidate the administration center. A dependency-free actual-source model executed under Node 18.19.1 reproduced that `load()` receives new list credentials while the already-open detail retains its old empty credentials array, with zero detail writes. This is not a mounted React or live-service reproduction.

## Goals and acceptance criteria

1. The explicit administration-center header Refresh refreshes the existing list using unchanged `load()` behavior.
2. If a professional detail is open when Refresh starts, it also fetches `/api/admin/provider-administration/` plus that professional's encoded ID using the existing `request()` helper.
3. A successful detail response updates only the `detail` snapshot. It must not call `open()` or set `profile`, `accountStatus`, `providerStatus`, `reason` or `selectedId`.
4. A failed detail request preserves the existing detail and all drafts and reports the failure using the existing `message` presentation and error style.
5. Without an open selection, Refresh remains list-only and makes no detail request.
6. If another professional becomes the open detail before the response returns, the old professional's response must not overwrite the new open detail. Check the current detail ID inside the functional `setDetail` updater.
7. A list-refresh failure must not prevent attempting the selected-detail refresh; `load()` already handles its own failure internally.
8. Keep the search form, pagination, existing mutation refresh paths, API routes and server behavior unchanged.

## Approaches and decision

### Proposed: explicit Refresh coordinator in the existing component

Add a local `async function refresh()` beside `load()`. Snapshot the open detail ID before awaiting, run `load()`, and then retrieve that detail when a target exists. Commit the new detail only if the current detail still has the captured ID. Use the existing `request()` and `setMessage(String(error))` pattern. Wire only the header Refresh to this coordinator.

This is the recommended approach for root review: one production file, no new props or page wiring, and an explicit user action makes preserving unsaved drafts unsurprising. The separate search-form button remains its existing list-search action even though it shares the translated Refresh label; do not silently expand the proposed scope to change it.

### Rejected for this wave: reuse `open(selectedId)`

This is shorter but resets editable drafts, including the reason, and therefore violates the central safety requirement.

### Deferred: automatic queue-to-center invalidation

A queue callback plus shared parent invalidation state could refresh after approval automatically, but touches multiple pages/components. It is not necessary to fix the explicit Refresh defect and is outside this wave.

## User-visible reproduction / expected result

1. Open a professional's Manage detail before that onboarding application is approved.
2. Leave a distinct unsaved display-name/legal-name/phone draft and reason; optionally change account/provider status selections without applying them.
3. Approve the application through the queue using an authorized test fixture.
4. Press the administration center's explicit header Refresh.
5. Expect current archived credentials/PDF filenames in the open detail and current list state, with every unsaved field unchanged.

Before this repair, step 4 updates the list but leaves detail stale. After the repair, no navigation or reopening Manage should be needed. This proposal does not promise automatic immediate refresh after queue approval.

## Scope and constraints

- Only production edit: `apps/admin/components/ProfessionalAdministrationCenter.tsx`.
- Only new regression test: `apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs`.
- No new dependencies, package or lockfile changes, Node upgrade, Postgres setup, live application requests, direct SSH, deployment or remote push.
- Use Node 18.19.1-compatible dependency-free actual-source model tests with `node:assert/strict`, `node:fs`, `node:test` and `node:vm`.
- All VPS operations, if later authorized, use only the installed VPS SSH Gateway plugin with node `vps-limited`.
- Never read `.ci` contents, dirty-path contents, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, `.env` files or secrets.
- These documents are local scratch drafts only. Do not upload, stage or commit them during this documentation task.

## Test contract

The new test must read the actual component source, extract the named function bodies and explicit header Refresh target, and execute those bodies in a VM with stubbed requests/state setters. Do not substitute a handwritten production algorithm or call a real `fetch`.

Before the production edit, execute the current header handler (`load`) and assert that refreshed detail contains the new document. This must fail because the current handler never writes detail. After the edit, the same behavior assertion runs through the actual newly wired `refresh()` and passes. Keep the existing `load()` body under test rather than replacing it with a mocked successful list load.

Cover success with preserved drafts, detail failure, no selection, changed selection during an in-flight detail read, and independent detail refresh after a handled list failure. Add a wiring assertion that the header uses the new coordinator while search submit retains its existing behavior. Model evidence does not establish React integration, visual rendering, request authentication, Prisma archival or deployment parity.

## Risks, limits and pending UAT

- `open()` cannot be reused: it clobbers drafts.
- The functional updater guards a response for a different currently open professional. General ordering of multiple overlapping refreshes for the same professional, or switching away and back to the same ID, is not redesigned here; do not claim otherwise.
- Refresh updates the server-backed detail snapshot without resetting controlled edit fields. Those drafts can intentionally differ from the refreshed snapshot until the operator saves or reopens Manage.
- The existing list busy indicator and request/error semantics remain unchanged; this is not a new global mutation lock.
- Browser UAT remains pending in an authorized test environment. Verify all three page scopes, document links, unsaved drafts and failure presentation before claiming user-visible completion.

## Approval gate

Root must review and approve this design and the accompanying plan before implementation. No production source or test has been changed by this documentation task.
