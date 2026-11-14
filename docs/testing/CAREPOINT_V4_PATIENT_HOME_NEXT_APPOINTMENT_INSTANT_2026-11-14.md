# CarePoint V4 — Patient Home next-appointment instant ordering

**Date:** 2026-11-14.
**Branch:** `feature/v4-patient-next-visit-instant-20261114`.
**Base:** `e63f4747430955167dcb4e3f790e2c87842e550d` (official `v4-test.yml` run #1371, 7/7 jobs PASS).
**Change classification:** bounded patient UI correctness fix on an isolated review branch, not yet promoted, deployed or clinically accepted.

## Defect and resolution

`apps/patient-mobile/lib/patient_home.dart` previously selected future appointments with a valid `DateTime.tryParse` check, then sorted their unnormalized `startsAt` **strings**. ISO-8601 strings with different UTC offsets may sort lexically in an order that differs from the actual instant. The Patient Home visit reminder could therefore display a later visit before an earlier one. No real patient data was used to establish this defect.

The dashboard now delegates to `apps/patient-mobile/lib/patient_home_appointment_selection.dart`. This pure Dart helper scans appointments without modifying input order, parses each ISO timestamp to a `DateTime`, excludes cancelled/completed/no-show visits and past or invalid timestamps, and chooses the chronologically earliest upcoming appointment with `isBefore`. Exact-instant ties retain their original order. No API, persistence, timezone preference, patient context or appointment mutation semantics were changed.

## Verification on isolated source

| Evidence | Result | VPS log |
| --- | --- | --- |
| Pure Dart chronological selection | **7/7 PASS**: mixed positive/negative UTC offsets, cross-midnight offsets, terminal/past/invalid rows, now-boundary, tied instants, empty inputs | `/opt/carepoint-v4/validation/v4-patient-next-visit-flutter-tests-20261114.log` |
| Existing Patient identity/context widgets | **6/6 PASS** (separate tests included in the 13-case run) | Same log |
| Actual Home widget with mocked HTTP transport | **1/1 PASS**: the displayed visit is the earliest absolute instant, not the lexically smallest timestamp | `/opt/carepoint-v4/validation/v4-patient-next-visit-widget-20261114.log` |
| Patient Flutter analyzer | **PASS, no issues** | `/opt/carepoint-v4/validation/v4-patient-next-visit-flutter-analyze-20261114.log` |
| Complete source regression suite | **523/523 PASS, 37 files, no skipped tests**, Node 22 with offline cached dependencies and bounded disposable Docker execution | `/opt/carepoint-v4/validation/v4-patient-next-visit-source37-20261114.log` |
| Patient-specific CI bypass contracts | **23/23 PASS** across old context gate and new ordering contract; these tests are included in the 523 above | Executed with `node --test .ci/v4-patient-next-visit-workflow.test.mjs .ci/v4-patient-widget-workflow.test.mjs` |

All test HTTP traffic is mocked within the Flutter widget test; no live PSP, patient, clinician, scheduling or environment integration was contacted. CI source contract tests are synthetic and do not replace the actual Flutter tests.

## Mandatory future CI behavior

`.github/workflows/v4-test.yml` adds the `Test Patient home next-visit ordering` step **only** for `patient-mobile` in the existing `flutter-web` matrix. It runs the two new Dart tests after the already-mandatory context-switch test and before production web bundling. The existing `v4-ci-isolated` runner assignment and `max-parallel: 1` are unchanged. `.ci/v4-patient-next-visit-workflow.test.mjs` rejects skipped, ignored, duplicated, omitted or reordered test commands; the source suite includes it as its 37th required test file.

## Release and acceptance limits

- The official run #1371 validates the **base** commit, not the future feature-branch commit. This change requires an **additional** exact-commit workflow run and review before merging into a release branch.
- The exact-source clinical UAT ledger still tracks **52 selected NOT_RUN** and **38 negatives** (23 NOT_RUN, 15 BLOCKED_POLICY); the bug fix does not grant any case PASS.
- No deployments, PR to `main`, existing V3/V4 service changes, `.env` files or production modifications are included.
- Following clean local validation, store the isolated feature branch in private Forgejo without force pushing. Before dispatching its workflow, confirm the actual remote commit SHA and that only the scoped runner is eligible.

## Remaining acceptance

1. Authorize or dispatch a bounded `v4-test.yml` `workflow_dispatch` on the feature branch, then verify all seven job results and specific new Patient Flutter test step for the exact commit.
2. Review a real role-authenticated Patient Home session in a **new isolated exact-SHA runtime** with synthetic appointment fixtures and capture independently reviewed UI evidence.
3. Keep clinical `PRIMARY_READY=false` until the complete 52-case UAT and mandatory negatives are genuinely signed off.
