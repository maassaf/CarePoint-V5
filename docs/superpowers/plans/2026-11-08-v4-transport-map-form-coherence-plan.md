# Transport Map Form Coherence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prevent a stale saved-center address from being paired with new map-picker coordinates in Patient transport.

**Architecture:** Reuse the existing `TransportLocation` → `_applyFormLocation` mutation path in `_pickOnMap`. Extend the existing map-picker source smoke to guard the exact relationship without touching backend or shared transport contracts.

**Tech Stack:** Flutter/Dart source, Node.js built-in `assert` and `fs` static smoke.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-transport-map-form-coherence-design.md`

## Global Constraints

- Base `f23fc64`, branch `candidate/v4-ci-admin-otp-catalog-20261107`, linked worktree `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`.
- Modify only `apps/patient-mobile/lib/patient_transport.dart` and `services/api/scripts/v2-transport-map-picker-smoke.mjs` for the implementation commit.
- Preserve existing dirty `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` without reading their contents.
- Denied `.github/workflows` and release ledger not accessed; no `.env`, V3, server state, DB/API requests, install, push, merge or deploy.
- Only VPS SSH Gateway `vps-limited` for VPS operations; local edits via apply_patch and upload through that Gateway. NetCTC <netctc@gmail.com> for commits.
- Source contract PASS does not imply Dart/Flutter UI runtime or browser UAT PASS. Node 18.19.1 on candidate; supported runtime/toolchain not proven.

## Review Focus

1. Old saved-center address + new map point with no geocoded address → stale address removed.
2. Map selection with resolved address → trimmed address retained.
3. Pickup and destination → same code path via named `pickup` argument.
4. Dialog cancel or disposed widget → no form mutation.
5. Existing saved-location selection, route preview and optional-coordinate semantics → unchanged.

---

### Task 1: Unify map result application

**Files:**
- Modify: `services/api/scripts/v2-transport-map-picker-smoke.mjs`
- Modify: `apps/patient-mobile/lib/patient_transport.dart:663–735`

**Interfaces:**
- Consumes: `_applyFormLocation(TransportLocation location, {required bool pickup})` already defined in `patient_transport.dart:759–767`.
- Produces: `_pickOnMap` calls the helper with the returned map `location` and original pickup boolean.

**Read-only preflight:** Verify exact worktree, branch, HEAD `f23fc64` and existing dirty-path names before editing; stop on unexpected state. Never read protected dirty-file contents. Before commit, review only the two allowed diffs and stage their exact paths.

- [ ] **Step 1: Extend the existing smoke first.** Extract the `_pickOnMap` source block between `Future<void> _pickOnMap({required bool pickup}) async {` and `TransportLocation? _formLocation`; assert both boundaries exist and are ordered. Require `if (location == null || !mounted) return;` immediately before `_applyFormLocation(location, pickup: pickup);`, with no controller writes between them, and no `if (location.hasAddress) addressController.text` in that method. Separately isolate `_applyFormLocation` and verify it writes the trimmed selected address or empty string, plus both selected latitude/longitude; no unrelated `: ''` may satisfy this check. Name the stale-address regression. Do not modify product source yet.
- [ ] **Step 2: Run RED.** `node services/api/scripts/v2-transport-map-picker-smoke.mjs` must exit nonzero from the missing helper-call assertion, not a module/import error. If execution is explicitly denied, stop; do not work around.
- [ ] **Step 3: Implement minimal fix.** In `_pickOnMap`, replace only the inline `setState` block that changes three controllers with `_applyFormLocation(location, pickup: pickup);` after existing guard.
- [ ] **Step 4: Run GREEN and regressions.** Repeat `node services/api/scripts/v2-transport-map-picker-smoke.mjs`; run the already-inspected dependency-free `node services/api/scripts/v2-transport-location-services-smoke.mjs` and `node services/api/scripts/v2-transport-phase5-smoke.mjs`. Run additional suites only after confirming their commands are read-only and cannot contact services or modify backend state; otherwise mark NOT_RUN. Report Node/toolchain/environmental failures explicitly. Flutter/browser UAT NOT_RUN unless actually available.
- [ ] **Step 5: Commit exactly two files** as NetCTC with message `fix(patient): clear stale map address on transport selection`; verify status still lists only the original three dirty paths; no push.
