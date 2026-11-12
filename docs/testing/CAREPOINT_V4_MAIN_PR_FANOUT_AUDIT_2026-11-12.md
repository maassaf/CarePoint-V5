# CarePoint V4 — main-targeted Pull Request risk audit

**Date:** 2026-11-12. **Base revision:** `e90df0b24bee21f36b4abe01d424ab856f38cf3e`.
**Result: `PR_PREFLIGHT_BLOCKED`.** This report is a conservative, read-only
source inventory, not an operational certification, a completed PR, or a
release approval.

## Existing main PR blast radius

The currently configured `pull_request` event on `main` is eligible to
activate **34 workflows** and up to **41 declarative jobs before applying
file path filters and dynamic matrix expansion**. **17** workflows lack a
path filter. Of the 41 distinct declared jobs, **37** do not declare the
repository-scoped `v4-ci-isolated` runner label, while only the four
`v4-test.yml` job declarations do. Those 37 jobs could be dispatched to
shared or otherwise unverified runners; existing shared execution is not
isolated merely because the V4 validation workflow is isolated.

The `mobile-native-compatibility.yml` matrix includes a **macOS-only**
`macos-15` job for iOS simulator compatibility. No matching macOS runner has
been attested on this Linux VPS. This does not authorize substituting a Linux
job or reporting its iOS tests passed. Matrix size can increase actual job
count beyond the 41 declarative YAML job definitions.

The read-only static scan also reports potential external release/write
signals in the following PR-eligible workflow files:

- `integrated-test-version.yml`
- `release1-container-compatibility.yml`
- `release1-immutable-containers.yml`

This classification only identifies relevant workflow permissions and
publishing commands as **source review signals**, not proof that a given
run actually writes/publishes: conditions, PR path filters and credentials
may prevent execution. Any PR-run publish/deploy behavior must be reviewed
individually, with write capabilities and side effects explicitly gated.

## Required before opening PR to protected main

1. Prove all PR-eligible jobs that might execute on the Contabo VPS use a
   bounded, isolated runner with service-sidecar and Docker-child cgroup
   limits; matrix expansion and any macOS runner must be accounted for.
2. Review container-release jobs for PR-scope **read-only/no-publication**
   behavior. Never rely on an image push or deployment to validate a PR.
3. Keep the full supported validation suite mandatory. Do not silence
   workflows, claim source-only checks as clinical UAT, or weaken test gates
   to reduce fanout. Test on the candidate exact SHA first.
4. Confirm the verified `candidate-12112026` tag stays on
   `3948a0cd1471ddac43f532a1d1a1e5c419e7fb57`; do not merge into main or
   deploy production from this readiness work.

The existing `.ci/v4-forgejo-pr-preflight.mjs` remains fail-closed with
exit code 2. It now exposes each declared job runner, unisolated job count,
macOS job count and potential write signals. Three additional focused tests
verify the real repo and reject misleading safe conclusions in synthetic
multi-runner and publishing-permission fixtures.

Controlled `workflow_dispatch` of `v4-test.yml` on the repo-isolated runner
is a separate, approved execution method; it does **not** resolve the
full-PR fanout blocker. The separate 38-case negative acceptance suite,
52-case live UAT program, clinical/financial decisions and `PRIMARY_READY`
remain outstanding. No `.env`, secrets, production credentials or live
clinical data are included in this audit.

## Optional file-path approximation (not a release gate)

A separate read-only `minimatch` comparison of the **250 changed files**
from `main...candidate` against the workflow `paths` / `paths-ignore` globs
suggests approximately **22 of 34** PR workflows and **29 declarative job
definitions** may match this exact revision. This is an estimate only:
Forgejo's path and negative pattern semantics, generated matrices, conditional
jobs and runtime events were not exhaustively reproduced by this script.
The conservative **34-workflow / 41-job** upper bound remains the basis for
avoiding an unsafe PR. The estimate does not authorize suppressing a gate.
