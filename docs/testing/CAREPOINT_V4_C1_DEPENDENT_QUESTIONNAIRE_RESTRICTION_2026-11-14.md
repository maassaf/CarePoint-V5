# CarePoint V4 — C1 restricted dependent questionnaires

**Decision:** C1 approved by project user on 2026-11-14. **Branch:** `policy/v4-c1-questionnaire-dependent-20261114`.

## Contract
The questionnaire API already uses a centralized, fail-closed `requirePatient` resolver that rejects dependent context and mismatched SELF identity before reading or writing questionnaire records. The Patient Health area already hides the questionnaire status card under a dependent banner. This change **also disables the Account questionnaire entry** while a dependent is selected and displays the explicit, localized restriction instead of offering an active mutation path. SELF questionnaire authoring remains available; no delegated authoring rights are inferred.

## Verification
- Existing and enhanced centralized API guard tests: **10/10 synthetic source tests PASS**.
- Real Flutter Patient context widget tests: **7/7 PASS**, including enabled under SELF, disabled under DEPENDENT.
- Real Flutter Patient analyzer: **No issues found**. Log `/opt/carepoint-v4/validation/v4-policy-c1-flutter-widget-20261114.log`.
- Complete isolated source suite: **510/510 PASS, 36 files**. Log `/opt/carepoint-v4/validation/v4-policy-c1-source-regression-20261114-r2.log`.
- Current code protects EN/ES/FR/AR localized restriction text.

## Remaining
PAT-NEG-06 requires signed exact-SHA authenticated HTTP UAT for status/no-change/submit under a dependent, and audit proof that no SELF fallback mutation occurred. Neither clinical UAT nor `PRIMARY_READY` is implied. No active systems were changed.
