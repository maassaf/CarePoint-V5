# Patient Home Visits Shortcut in Empty State — Design

**Date:** 2026-11-08
**Project:** CarePoint-V4, isolated candidate branch only

## Intent and user-facing contract

The Patient Home visit reminder continues to show the nearest valid upcoming appointment when present, or the existing localized `noUpcomingVisit` message when none exists. In **both** states, exactly one existing `openVisits` action must be visible and call `widget.onOpenVisits`, which is already wired to the Visits tab in `main.dart`. This lets patients reach their visit history even without future appointments.

## Constraints and non-goals

- Preserve card key, translated strings, appointment filtering, provider/date fields, button icon, callback, and navigation behavior.
- Do not change APIs, scheduling, permissions, authentication, V3, deployed services, or protected/dirty paths.
- Work only in the existing linked candidate worktree; no push, merge, or deployment.
- A source-level regression smoke may run under standalone Node 18, but it is **not** Flutter widget, visual, or navigation UAT; these require a separate supported environment.

## Approaches

1. **Selected: move the existing CTA after the conditional visit content.** A single button covers both states, matching the adjacent medication card pattern.
2. Duplicate the CTA in the no-visit branch. Rejected: unnecessary duplication and callback/style drift.
3. Extract a new card component. Rejected: no reusable interface is needed for this focused behavior.

## Behavior and boundaries

- Empty/upcoming-excluded appointments: show the empty-state message and Open Visits once.
- Future valid appointment: retain its name, provider and date; show Open Visits once.
- Clicking Open Visits retains the existing callback route to Visits; do not modify `main.dart`.
- The action is available while the card is in any rendered state, including transient loading/error; existing card behavior remains otherwise unchanged.

## Verification

- Observe a pre-fix failure and post-fix success in a narrow source-structure guard, with the limitation recorded clearly.
- Run pre-existing safe, focused checks if inspected and allowed; check `git diff --check`.
- Defer real Flutter widget interaction and browser UAT; never mark them PASS from source checks.
