# CarePoint V4 — Sixteenth-Wave Patient Find Care Quick-Actions Design

## Goal

Prevent regression of the already-implemented Patient quick-action split:
**Home** retains Notifications and Secure Messages; **Find Care** omits those
communication shortcuts while preserving emergency ambulance, scheduled
medical transport and availability alerts where applicable.

## Current source and acceptance

`apps/patient-mobile/lib/main.dart` has two entry helpers:

- `_homeQuickActions()` passes `includeCommunications: true`.
- `_findCareQuickActions()` passes `includeCommunications: false`.

The shared `_patientQuickActions({required bool includeCommunications})`
renders transport actions under a separate `transportModuleEnabled` gate,
communication actions only under `includeCommunications`, and availability
outside both gates. The Home and Find Care headers call their respective
wrappers. The layout currently chooses five desired columns for Home and
three for Find Care, then constrains them responsively.

## Approach

Add a dependency-free Node18 `node:test` **source-contract** script under the
Patient app. It reads only the allowlisted `main.dart` source, uses unique
bounded region extraction and checked balanced delimiters where a nested
widget/list must be isolated, and asserts the actual Dart wiring and guard
placements. A future Flutter widget UAT remains necessary to prove rendered
visibility, clicks, navigation and localization.

Alternatives considered:

- **Flutter widget tests now:** the preferred ultimate behavioral evidence,
  but Flutter/Dart and resolved dependencies are unavailable in this worktree.
- **No regression guard:** leaves a specifically requested UI distinction
  vulnerable to accidental structural changes.

## Required source invariants

1. One Home wrapper passes `true` and one Find Care wrapper passes `false`;
   neither bypasses the shared required-boolean helper.
2. The Home dashboard header uses only the Home wrapper and Find Care's
   discovery header uses only the Find Care wrapper.
3. Notifications and Messages each occur once in the helper's guarded
   communication block, with existing session/locale parameters unchanged.
4. Emergency and medical transport stay in the independent transport gate;
   availability remains outside both gates. Their current callbacks/params
   are preserved.
5. Responsive five-versus-three intended columns and existing breakpoints
   remain associated with the shared helper.

## Constraints and non-goals

- Create one test only: `apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs`.
- No Dart production edits, dependencies, `.env`, Flutter installation,
  database changes, live requests, deployments, push, merge or release claims.
- Use only VPS SSH Gateway and the dedicated candidate branch.
- Never read `.ci` content or either protected file; preserve the three
  existing dirty paths without staging them.
- These tests prove source structure, **not** rendered layout, Home/Find Care
  navigation, patient permissions or authenticated UAT.
