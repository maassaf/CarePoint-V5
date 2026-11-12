# CarePoint V4 — SEC-06 Patient clinical context remount reconciliation

**Checkpoint:** 2026-11-12
**Branch:** `candidate/v4-patient-context-reconcile-20261112`
**Base:** `4e5635a` (unreleased cumulative V4 source candidate)
**Recovered isolated work:** `a5812ed` (older Patient context
switching code and proposed Flutter widget tests)
**Status:** SOURCE_ONLY_PASS; NATIVE_WIDGET_BUILD_BLOCKED;
AUTHENTICATED_UAT_NOT_RUN; RELEASE_NOT_READY.

## Functional source change

Cherry-picked the old isolated Patient context-switch implementation,
merging automatically without dropping the current new Patient
Home, Find Care, Finance-account, Visits, Profile questionnaire or
remaining app features. PatientShell now starts behind an identity
confirmation gate, invalidates stale responses with request/refresh
epochs, remounts the persistent IndexedStack on context changes and
account changes, and denies visibility of clinical tabs if the
server-confirmed patient ID and mode differ from the selected
dependent. Returning to SELF requires an explicit POST and
identity confirmation. Family members screen now reports the
acknowledged patient ID/mode instead of a simple boolean. Error and
recovery wording is supplied in EN/ES/FR/AR.

Six actual Flutter widget tests were staged in
`apps/patient-mobile/test/patient_context_switch_test.dart`, covering
switch remount, pending context response, wrong-patient response,
initial context verification, session replacement, and explicit SELF
recovery. **They have not run.** No Flutter SDK was available in
the SSH observer. The recovered source adds direct development
dependencies `flutter_test` and `http` to the Patient pubspec.
The current `apps/patient-mobile/pubspec.lock` does not contain the
new `flutter_test` SDK package entry. It requires legitimate
Flutter `pub get`/lockfile regeneration on a supported isolated
toolchain, including lock integrity and analyzers before this branch
may be merged into CI/development. Do not fabricate a lockfile.

## Reproducible bounded source-only evidence

- Added `.ci/v4-patient-context-remount-contract.test.mjs` with
  **11/11 PASS**, checking keying, stale-response guards, expected
  identity matching, same-account family switching, explicit SELF,
  four locale error copy, questionnaire placement and staged
  Flutter tests/lockfile constraint.
- Combined V4 source-only security/contract/finance/Patient suite:
  **220/220 PASS** at this candidate.
- Admin/Patient/API source regression suite: **105/105 PASS**.
  **325/325 total are source-only checks**, not clinical runtime
  or real user acceptance.
- Four existing dependent/observation source scripts exited 0,
  including the Patient dependents submission contract.
- No full Dart syntax analyzer, Flutter widget runner, actual mobile
  network/refresh, clinical multi-role UAT or PostgreSQL service
  was started. The separate 38 negative UAT specification cases
  remain unexecuted.

## Release exit

Regenerate Patient `pubspec.lock` with pinned Flutter toolchain;
validate exact app navigation and accessibility in all locales;
run six Flutter tests and code analyzer; execute SELF/D1/D2 switching,
late previous-context responses, revocation during refresh, session
replacement, and browser/mobile UI with synthetic identities under
isolated HTTP/backend runtime. Do not claim `PRIMARY_READY` or
SEC-06 runtime closure from this source snapshot.

No .env, secrets, real patient data, live DB, V3, deployed V4,
ports or protected Git branches modified.
