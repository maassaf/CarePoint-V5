# CarePoint-V4 Forgejo Main Protection — Activation Checklist

Verified: 2026-10-09. Repository: `netctc/CarePoint-V4` (Forgejo, private).

## Current live evidence

- PR **#24** — `ci/forgejo-v4-bootstrap-20261009` — has 1 successful lightweight check, **50 skipped legacy jobs**, and 0 unfinished jobs on SHA `eff44bd4d8fe4af48dd956778bf7f80a51cc76e4`.
- V4 runner ID 10 is online; shared capacity is 1. V3/V4 deployment releases remain untouched.
- Repository database verified **0 branch-protection rules** for V4 and **0 repository labels** called `ci-full`.
- Historical 84/84 functional UAT applies to SHA `901d9355…` only. Current deployed SHA `d312f4da…` has passed public checks; authenticated release acceptance remains pending.
- The exact iOS matrix of four apps is preserved in `.github/workflows/mobile-ios-compatibility.yml`, **manual dispatch only**, requiring a real `macos-15` runner. No macOS build has run in Forgejo.

## Required Forgejo administrator actions (before merge)

1. In **Issues → Labels**, create repository label **`ci-full`**. Description: *Run the full legacy CI suite for a trusted, reviewed PR in this repository*. Assign it **only** to trusted first-party PRs for explicit full validation, not to untrusted forks.
2. In **Settings → Branches**, add a protection rule for branch **`main`**. Deny force-push and deletion. Restrict direct pushes, including administrative bypasses where the policy supports it. Require Pull Request review and approvals as appropriate for the available maintainer team. Do not inadvertently lock out the sole administrator.
3. Enable required **status checks** for PRs and select exactly:
   `CarePoint V4 Forgejo Lightweight Gates / Security, lockfile and UAT evidence contracts (pull_request)`
   This context was observed as **success** in Forgejo's commit status records for PR #24. Do not select skipped legacy checks as required.
4. Verify **PR #24** still shows a successful required check and no pending Mac jobs **after** the protection rule. Inspect its changes, review policy, and merge through Forgejo only after these controls pass.
5. Keep the `[ci-full]` commit-message opt-in reserved for deliberate full CI on main pushes; avoid accidentally adding it to routine merge commit messages. PR `ci-full` label and main-push `[ci-full]` marker are distinct controls.
6. Provision a legitimate macOS/Xcode runner before running the manual iOS compatibility matrix. Never label a Linux runner `macos-15` just to satisfy job scheduling.

## Post-protection evidence gate

- Main branch protection exists; direct-push protections and exact required status context verified.
- Repository `ci-full` label exists and is assignable by authorized maintainers.
- PR #24 latest SHA is unchanged and no merge has occurred until explicit readiness review.
- Lightweight CI is green; full legacy integration/E2E remains gated rather than falsely represented as PASS.
- Historical UAT and current-release test evidence remain separate.
- V3/V4 application health endpoints continue to return 200; no production data mutation.

**Do not edit Forgejo PostgreSQL tables directly** to establish protections or labels. Use supported Forgejo web administration or a properly authorized API request.
