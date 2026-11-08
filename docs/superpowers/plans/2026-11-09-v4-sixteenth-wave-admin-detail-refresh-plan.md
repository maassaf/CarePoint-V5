# CarePoint V4 Administrative Detail Refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. The root/user must approve the design and execution method before implementation. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the administration center's explicit header Refresh retrieve selected credential/document detail without erasing unsaved drafts.

**Architecture:** Add one local refresh coordinator in `ProfessionalAdministrationCenter.tsx`, reuse its existing list loader and authenticated request helper, and update only the selected detail snapshot. A functional detail setter rejects a response belonging to a different currently open professional. No queue-to-page invalidation or backend changes.

**Tech Stack:** Existing React/TypeScript client component; Node 18.19.1-compatible built-in source/model tests, without new dependencies or Postgres.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-sixteenth-wave-admin-detail-refresh-design.md`

## Global Constraints

- Only production edit: `apps/admin/components/ProfessionalAdministrationCenter.tsx`.
- Only new regression test: `apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs`.
- No new dependencies, package or lockfile changes, Node upgrade, Postgres setup, live application requests, direct SSH, deployment or remote push.
- Use Node 18.19.1-compatible dependency-free actual-source model tests with `node:assert/strict`, `node:fs`, `node:test` and `node:vm`.
- All VPS operations, if later authorized, use only the installed VPS SSH Gateway plugin with node `vps-limited`.
- Never read `.ci` contents, dirty-path contents, `.github/workflows/v4-test.yml`, `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`, `.env` files or secrets.
- These documents are local scratch drafts only. Do not upload, stage or commit them during this documentation task.
- Keep search, pagination, mutation paths, queue archival semantics and backend APIs unchanged. UI UAT is pending, not waived by source/model passes.

## Review Focus

1. Unsaved display-name/legal-name/phone, account/provider status and reason drafts survive a successful selected-detail refresh.
2. A rejected detail request preserves the current snapshot and drafts while reporting the existing error presentation.
3. No open detail means no detail request and unchanged list refresh behavior.
4. Selecting a different professional before an old detail response resolves prevents that response replacing the current detail.
5. A handled list-load failure does not suppress a selected-detail read; Refresh wiring must not accidentally change search submission.

---

## Task 1: Refresh selected detail through the explicit header action

**Files:**

- Modify: `apps/admin/components/ProfessionalAdministrationCenter.tsx` near existing `load()` and header Refresh, approximately lines 50–60 and 123 at the inspected baseline.
- Create/Test: `apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs`.

**Interfaces:**

- Consumes: existing `load(targetPage = page, targetPageSize = pageSize)`, `request(path: string, init?: RequestInit)`, `detail`, `setDetail`, `setMessage` and draft state from this component.
- Produces: local `async function refresh()` with no parameters and inferred `Promise<void>` return. It snapshots `detail?.id`, awaits existing `load()`, and, if selected, requests the encoded provider detail URL and updates `detail` only when the current detail ID still matches the captured ID. Its detail-read error catch uses `setMessage(String(error))`.
- UI entry point: only the explicit header button changes from `onClick={()=>void load()}` to `onClick={()=>void refresh()}`. Search form and other loader callers remain unchanged.

- [ ] **Step 1: Verify the exact execution target and clean edit scope.**

Through `vps-limited` only, inspect HEAD and `git status --short` without reading dirty contents. Confirm the two production/test targets are clean and available; stop if either is unexpectedly dirty or the baseline has changed materially. Inspected baseline was `ffc91f2efd221fd72a5718a01f58c6cbf480a63d`; root determines the approved execution base. No unrestricted recursive reads.

- [ ] **Step 2: Write the dependency-free actual-source RED tests.**

Read the component relative to the test using `new URL('../components/ProfessionalAdministrationCenter.tsx', import.meta.url)`. Capture the header's actual `load` or `refresh` invocation and execute that named function body in one `node:vm` context. Extract and execute the actual existing `load()` as well, with the component's request/state names stubbed; do not supply a handwritten coordinator or real network implementation. Extraction must assert boundaries exist, fail closed on unexpected source shape, and be narrowly confined to this component. Use plain JavaScript-compatible inferred bodies for the new helper so the test requires no TypeScript compiler.

Name the cases and assert these exact behaviors:

```javascript
// Header action receives a new detail fixture {id:'provider-a', credentials:[
//   {id:'archived', documents:[{id:'pdf', fileName:'approved-license.pdf'}]}
// ]}; list fixture separately contains the same provider's current list state.
// Initial detail is {id:'provider-a', credentials:[]}.
test('header refresh updates selected documents without resetting drafts', async () => {
  // Execute the actual wired handler, then assert:
  assert.equal(state.detail.credentials[0]?.documents[0]?.fileName, 'approved-license.pdf');
  assert.equal(state.listWrites, 1);
  assert.deepEqual(state.draftWrites, []);
  assert.equal(state.selectedId, 'provider-a');
});

test('detail failure preserves snapshot and drafts and reports the error', async () => {
  // Stub only the selected-detail request to reject Error('detail unavailable').
  // Assert the initial detail object and draft values are unchanged,
  // draftWrites is empty and message contains 'detail unavailable'.
});

test('no open detail refreshes the list without requesting detail', async () => {
  // Start detail=null; assert only the list URL is requested and listWrites=1.
});

test('late detail response does not replace a different open professional', async () => {
  // Defer provider-a detail response, change current detail to provider-b,
  // resolve provider-a, then assert current detail.id remains 'provider-b'.
});

test('handled list failure still allows selected detail refresh', async () => {
  // Reject list request, return new detail; assert load's error path ran,
  // detail was fetched and updated, and no draft setter ran.
});
```

The harness must support functional `setDetail` updates against current state, not against a permanently captured fixture. Record every draft setter and supply distinct unsaved values for profile fields, both status controls and reason. Add source wiring assertions for the explicit header coordinator and the unchanged search form handler.

- [ ] **Step 3: Run RED against the unmodified component.**

Run `node --test apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs`.

Expected: the selected-document behavior assertion fails because the current header runs `load()` and never writes selected detail. Record that specific failure; an extraction failure, missing tool, syntax error or unavailable dependency is not acceptable RED evidence. Existing list-only/no-selection behavior can already pass.

- [ ] **Step 4: Implement the one-file coordinator and wiring.**

Implement the interface above, placing `refresh()` after `load()` and before the existing effect. Snapshot `detail?.id` before awaiting. For the selected detail request use `'/api/admin/provider-administration/' + encodeURIComponent(targetId)`. Commit with `setDetail(current => current?.id === targetId ? body : current)`; do not initialize form state or call `open()`. Catch detail-request failures using existing message handling, preserving prior detail. Change only the explicit header action to call `refresh()`.

Do not introduce props, shared events, new state-management packages, queue callbacks, page changes, remount keys, schema changes or unrelated cleanup. Do not claim a general solution for overlapping same-provider requests.

- [ ] **Step 5: Run GREEN and bounded regression checks.**

Run:

```bash
node --test apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs
node --test apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs
git diff --check -- apps/admin/components/ProfessionalAdministrationCenter.tsx apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs
git diff --stat -- apps/admin/components/ProfessionalAdministrationCenter.tsx apps/admin/scripts/v4-provider-administration-detail-refresh-smoke.mjs
git status --short
```

Expected: new tests pass with zero failures; existing governance tests retain their inspected 8/8 passing result; whitespace check is clean; only approved new implementation/test changes are attributable to this task. Do not run an aggregate test command that could read protected `.ci` files. Record Node version and classify evidence as actual-source model tests, not browser/DB integration.

- [ ] **Step 6: Review the minimal diff and report pending UAT.**

Review only these two clean task paths. Verify no draft setter was added to `refresh()` and that search, pagination, own mutations and API contracts remain untouched. Seek root review before any commit or broader action; this plan does not authorize staging, committing, pushing or deployment.

## Pending UI UAT (separate authorization/environment required)

- [ ] In an authorized test environment, exercise Doctors, Providers and Transport Providers administration centers with existing test identities. Confirm current detail credentials/documents appear on explicit header Refresh after queue approval.
- [ ] Leave distinct unsaved profile fields, both status controls and reason; confirm all survive Refresh. Reopen Manage separately to confirm that its existing intentional initialization behavior has not changed.
- [ ] Verify no-selection list refresh, search submission, pagination and document viewing remain usable.
- [ ] Verify failed selected-detail reads retain old detail and expose a visible error, and a late response does not replace a different selected professional.
- [ ] Record actual browser/environment results or leave UAT explicitly pending. Do not infer archival correctness or deployed parity from source/model GREEN.

## Documentation-only handoff

This draft has not been implemented. Root review and design approval are pending. No existing source, remote files, staging area or live services are changed by preparing these documents.
