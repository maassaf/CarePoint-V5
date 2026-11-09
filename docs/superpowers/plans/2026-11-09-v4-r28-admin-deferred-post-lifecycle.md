# R27 Admin Deferred POST Lifecycle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans only after approval to implement. Steps use checkbox (`- [ ]`) syntax for tracking. This document is planning only; it authorizes no implementation, staging, commit, or remote write.

**Goal:** Prevent an obsolete Admin governance action continuation from causing state writes, reloads, or global login redirects **after the relevant passive-effect cleanup has run**. Route-away timing before that cleanup remains an authenticated-browser validation question.

**Architecture:** Keep R26 latest-started GET ordering and introduce a separate lifecycle generation for actions. Capture that generation at action start; cleanup invalidates it. An action-owned reload must retain its original owner across both fetch and JSON boundaries, rather than acquiring fresh validity when the old POST finishes.

**Tech Stack:** Existing React/TypeScript component; dependency-free Node18 `node:test`, `node:assert/strict`, and `node:vm` source/model harness. No dependency installation or new public API.

**Spec/evidence:** `sdd/r27-admin-old-post-lifecycle-trace.md`; `docs/superpowers/specs/2026-11-09-v4-r26-governance-reload-race.md`; corresponding R26 plan; `sdd/r26-reload-impl-report.md` and `sdd/r26-reload-task-review.md`.

## Global constraints and exact scope

- Any later VPS operation must use VPS SSH Gateway only, node `vps-limited`, candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`. Trace observed HEAD `c6cb1be`; a later executor must verify current identity before work, not assume it is unchanged.
- Proposed production edit: only `apps/admin/components/ProviderGovernanceQueue.tsx`, confined to private generation ownership, `load`, `act`, and existing scope-effect cleanup. Proposed new test: `apps/admin/scripts/v4-provider-governance-post-lifecycle-smoke.mjs`.
- No backend, routes, callers, translation, filtering, pagination, permission, note validation, document preview, request contract, shared navigation, or decision semantics changes. Preserve R25 success-only terminal row removal.
- Do not read/edit/stage protected user-dirty `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, or `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. No broad scans, secrets, `.env`, V3, deploy, push, merge, live requests, or tooling installation.
- This local planning task makes no candidate edits and performs no tests. Test creation/execution and source edits require a separate implementation handoff.

## Evidence and reachability boundary

The R27 trace reports unguarded POST continuation at component lines 250–283. Existing scope cleanup invalidates GETs already started, but an old POST can later start a new `load`, which advances the old ref and becomes eligible again. POST 401 directly calls global `window.location.assign`; successful POST can launch a GET whose 401 also redirects. These are not necessarily harmless React unmounted-state no-ops.

The three inspected production callers use fixed doctor/general/transport props and a fixed transport-family constant. Do **not** describe them as tabs switching the scope of a retained queue instance. A prop-rerender test pins a reusable component contract only. Actual route-away/unmount behavior and a user-visible redirect remain unverified.

## Lifecycle-generation contract

1. A private numeric ref (suggested name `lifecycleGeneration`) identifies the current effect lifetime. Capture its value in `act` before starting POST. Existing scope-effect cleanup increments it for both unmount and dependency change; a cleanup/setup replay also invalidates the prior owner. A mounted boolean is insufficient.
2. Action validity is equality with that captured lifecycle generation, **not** equality with `loadSequence`. An ordinary same-scope manual refresh may advance GET ordering without invalidating a pending action.
   Capture the generation before starting POST; retain the exact captured owner in `load(ownerGeneration)`. For ordinary `load()` calls, use a default only when the owner argument is absent (not a truthiness fallback); keep JSX event handlers as `() => void load()` so React event objects cannot be treated as generation owners.
3. After POST fetch settles, check validity before examining/acting on 401. After awaited JSON parsing, check again before error/success handling, notes/rows/state changes, or invoking reload. Gate catch and finally independently; recheck after awaited reload before expanded-state publication.
4. Let `load(ownerGeneration?: number): Promise<void>` accept the captured action owner when called by `act`. Before incrementing `loadSequence`, changing loading/error, or starting fetch, reject an invalid supplied owner. At existing response, parsed-payload, catch, and finally boundaries, require both current GET sequence and current lifecycle owner. Ordinary loads acquire the current lifecycle generation at entry; action-owned loads never replace their original owner with the current ref.
5. Cleanup continues to invalidate R26 GET sequence as well. A reload already started while valid becomes inert after cleanup, including a later 401, JSON failure, or fetch rejection. An invalid owner must not increment sequence and steal ownership from a valid newer GET.
6. A discarded client continuation does not cancel/reverse a server decision. Do not automatically retry POST or invent rollback. Current-lifecycle 401 still redirects using existing login/next behavior; only obsolete continuations lose that authority.
7. On a synthetic *retained* component-instance scope change, an obsolete action's guarded `finally` cannot clear its old `working` flag, which may remain set and disable buttons. This plan deliberately excludes a scope-reset product change. Fixed-scope production callers do not demonstrate that workflow; tests establish absence of obsolete writes, not complete scope-switch usability.

## Review focus

- Global effects after unmount: direct POST 401 and reconciliation GET 401 must be suppressed when obsolete.
- JSON boundary and failure paths: deferred parse resolution/rejection and fetch rejection must not bypass ownership checks.
- Scope cleanup and effect replay: stale owners remain invalid even after setup runs again; new actions work.
- Independent ownership axes: manual GET refresh must preserve a valid POST; invalid old action must not supersede a current GET.
- Legitimate behavior: successful approve/reject and request-changes, validation, current 401, and reconciliation errors retain existing contracts.

## Task 1: Pin deferred POST ownership and apply the minimal guard

**Files:** Create the focused test above; modify only the component above after behavioral RED. Existing tests are run unchanged unless a narrowly documented callback-extraction adapter is demonstrably required; stop for review before expanding scope.

**Harness interfaces:** Extract the actual `act`, `load`, and scope-effect bodies with unique-owner assertions, as R26 does; share refs across successive synthetic scope closures. Supply deferred endpoint-specific fetch/JSON, redirect recorder, functional setters, and state-write/fetch logs. Perform only explicitly enumerated TypeScript stripping. Exercise cleanup extracted from source, not a hand-written imitation. This is not mounted React.

- [ ] **Step 1 — Write failing behavior tests.** Each stale test clears logs immediately after cleanup/new-scope setup and asserts no later obsolete writes or global effects. Do not mistake state set before cleanup for a post-cleanup violation. Use the following cases:
- [ ] **Preflight existing test harness compatibility** before source edits: inspect only the exact five existing Admin scripts' extraction anchors for `load` signature and handlers. An adapter parse/syntax failure is neither an acceptable RED nor evidence of a functional regression. If the signature change breaks an unchanged harness, stop for approval of the minimal test-only compatibility adjustment before expanding file scope.

| Test | Controlled schedule | Required assertions |
| --- | --- | --- |
| `unmounted_post_401_is_inert` | Start POST; invoke cleanup; settle POST 401 | Zero redirects, follow-up GETs, and post-cleanup action state writes |
| `unmounted_post_success_is_inert` | Start POST; cleanup; settle success | Zero follow-up GETs, notes/rows/expanded/error/working writes |
| `obsolete_scope_post_cannot_steal_new_get` | Start A POST; cleanup A/setup B; leave B GET pending; settle A success; then finish B | No A GET; B owns loading and publishes only B rows |
| `obsolete_scope_post_after_b_success_is_inert` | Start A POST; transition and finish B GET; settle A success | B rows/page/error/loading/expanded/working snapshot unchanged by A continuation |
| `obsolete_post_json_is_inert` | Resolve POST headers; hold JSON; cleanup; settle parsed success or error | No reload, row removal, notes/error/finally writes; include rejected JSON variant |
| `obsolete_post_rejection_is_inert` | Start POST; cleanup; reject fetch | No stale error/finally writes |
| `owned_reload_invalidated_midflight` | Current POST succeeds and starts one GET; cleanup; settle GET 401, success JSON, non-OK, JSON rejection, or fetch rejection | That **already-started** GET count remains one; no additional GET, global redirect, or stale GET/action writes, including post-reload expanded state |
| `cleanup_setup_does_not_revive_owner` | Pending POST; cleanup/setup replay with same scope; settle old POST | Old owner inert; a newly initiated action succeeds |
| `same_scope_refresh_preserves_action` | Pending POST; manual GET refresh completes; POST succeeds | POST remains valid; one action reconciliation GET; intended terminal removal/reload/expanded behavior |
| `current_post_paths_unchanged` | Valid approve/reject success, request-changes, denied/non-OK/rejected POST, missing note, current POST 401 | Existing success/error/validation behavior and current redirect retained; no unintended POST/retry |
| `current_owned_get_401_redirects` | Valid POST success; reconciliation GET 401 before cleanup | Existing global redirect still occurs |

Use at least one doctor-to-other-provider and one include/exclude-family synthetic transition, asserting actual captured filtering. These are synthetic contract cases, not proven production navigation paths. For success controls record exact current source behavior for expanded state before patching; preserve it rather than inventing a new UX. Do not add scope-change state-reset policy to solve an unrelated pre-existing `working` value. Assert old POST cannot advance GET sequence or steal ownership of a newer pending GET, and current POST 401 and GET 401 each redirect once with the existing `next` behavior.

- [ ] **Step 2 — Run RED before source changes.** Run `node --test apps/admin/scripts/v4-provider-governance-post-lifecycle-smoke.mjs` through the authorized Gateway from the candidate root. Expected: direct stale 401, post-cleanup reload, and stale publication assertions fail against unguarded current source; current-path controls pass. Syntax/extraction failures or missing-token assertions do not count as RED. Record exact baseline HEAD, exit status, and failing behavior assertions.
- [ ] **Step 3 — Apply only lifecycle ownership.** Implement the contract above in the exact component; preserve GET sequencing and existing success/error logic. No hook extraction, generalized async framework, abort-only solution, or callsite change.
- [ ] **Step 4 — Run GREEN and existing gates.** Run the new test plus unchanged `v4-provider-governance-reload-race-smoke.mjs`, `v4-provider-governance-actionable-queue-smoke.mjs`, `v4-provider-governance-request-changes-review-smoke.mjs`, `v4-provider-governance-pagination-smoke.mjs`, and `v2-b6-governance-smoke.mjs` with `node --test`. Expected: exit 0, all tests passing. Include explicit stale non-OK and deferred rejected JSON GET checks if the new harness can pin them locally, addressing R26 review gaps. Run scoped `git diff --check` for owned tracked paths and inspect new-test whitespace separately; inspect only exact owned diff. Record limitations and avoid reading protected dirty contents.
- [ ] **Step 5 — Independent review and stop.** Review actual code/tests against every ownership boundary and current-path control, including loading/working writes and sequence non-interference. Report evidence to root. No stage/commit/push/deploy in this task; integration requires coordinator authority.

## Confidence, deferred runtime validation, and handoff

This plan derives from the local source-trace and R26 evidence documents; no fresh remote source was read and no behavior was executed for this plan. Confidence is high in the described control-flow gap, conditional on the recorded source remaining unchanged; confidence is limited in current production reachability/timing. Node source/model tests establish continuation ownership, not React effect scheduling, compilation, route retention, server persistence, or authenticated UAT.

A separate browser fixture should later hold a real action response, navigate away to unmount the queue, release POST 401/success and reconciliation GET 401, and verify the current page does not redirect. A valid current-page 401 control is essential. The proposed source harness invokes cleanup explicitly and cannot establish when React passive cleanup executes relative to navigation and microtasks. If suppression is required immediately when navigation starts, that stronger behavior needs a separately reviewed design. This browser test requires approved compatible isolated runtime, authentication, and non-destructive fixtures; until available label browser UAT, full Next build/typecheck, and production symptom reproduction **NOT_RUN**. No claim of fixed runtime behavior is justified by this planning document.

Self-review: all five review-focus classes map to named cases; owner and request generations stay distinct; exact production/test scope remains one component plus one new test; no same-instance production tab-switch assumption; all implementation and verification boxes intentionally unchecked.
