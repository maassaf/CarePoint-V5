# CarePoint V4 — immutable UAT evidence integrity gate

**Date:** 2026-11-14. **Candidate under UAT:** `36e92aff1e63195c8146eeabd7abab5c784ee774`.
**Source branch:** `review/v4-uat-verification-20261114`.
**Classification:** source-level evidence integrity gate; **not** an authenticated clinical UAT execution or release approval.

## New reusable evidence check

- `ops/test-v4/v4-uat-evidence-ledger-guard.mjs` reads and cross-checks the exact-candidate ledger, 52 selected UAT case inventory, and the 38-case negative regression inventory. It is deliberately read-only and never executes HTTP requests or modifies an application/database.
- `.ci/v4-uat-evidence-ledger-guard.test.mjs` contains **23 mutation/positive contract tests**. Any fabricated PASS exists only in a deep-cloned **in-memory** test fixture. The persisted UAT ledger is not modified.
- The test file is mandatory within `.ci/v4-source-regression-suite.mjs`; the corresponding source-regression workflow contract inventory count is updated from 35 to 36 test files.

**Required before changing any case to PASS:** exact 40-character served API SHA, matching client SHA for UI cases, explicit source attestation and content-addressed evidence, authenticated tester, independent reviewer, timestamped execution and capture, the actual observed result, and immutable evidence reference. Negative cases additionally require synthetic fixture identity, tested role, environment, expected result and request correlation. A policy-dependent negative needs approved policy decision reference and decision authority.

**Fail-closed constraints:** no skipped/duplicated/reordered case IDs, no changes to original policy-dependent flags, no unsupported states, no fabricated evidence on NOT_RUN cases, no stale aggregate counters, and no `PRIMARY_READY` without **all** 52 selected and 38 negative PASS cases plus signed release authority evidence. Code-source tests and asset hash checks cannot grant clinical UAT PASS.

A future legitimate environment-only health case may have clinicalUatExecuted=false; clinical domain cases may not. The checker allows future completed cases with fully supported evidence, rather than permanently forcing NOT_RUN. It requires a positive exact-served source attestation before any PASS can be recorded.

## Real state as independently verified

| Gate | Observed |
| --- | --- |
| Current selected UAT ledger | **52 NOT_RUN, 0 PASS** |
| Policy-independent negatives | **23 NOT_RUN** |
| Policy-dependent negatives | **15 BLOCKED_POLICY** |
| Actual authenticated candidate UAT | **not executed** |
| Candidate-release served SHA | **not attested** |
| PRIMARY_READY | **false** |
| Evidence guard focused tests | **20/20 PASS** |
| New Docker Compose template static isolation | **PASS**: exactly three isolated services, private/internal Docker network, read-only services, CPU/memory/PID limits, no published host ports |

The no-port disposable template was written outside the Git repository at `/opt/carepoint-v4/validation/v4-runtime-lab-36e92aff-20261114/compose-uat-isolated.yaml`. It contains **no secret values**. The secure tool interface refused the subsequent operation that would create short-lived synthetic runtime credentials. That refusal was respected: **no runtime credential files or containers were created**, the Compose services were not launched, and the deployment has not been attested. Do not circumvent this restriction with alternate credentials or access to pre-existing applications.

The existing old isolated API is running at `fc2ed0eb1a25e9942f9f1f44ddd6a48a005f58d7`, not the candidate SHA. The active V4 test API remains on its earlier image. **Neither** is suitable to sign off the candidate's exact-SHA 52-case UAT.

Forgejo CLI authentication is not currently usable for an approved automated `workflow_dispatch`. The last confirmed `v4-test.yml` run is from an older commit, not the review HEAD. Do not invent a successful Actions run, regenerate administrative tokens, or trigger unrelated unbounded push/PR workflows to bypass the missing workflow-dispatch permission.

## Reproduction on an authorized checkout

```sh
node ops/test-v4/v4-uat-evidence-ledger-guard.mjs
node --test .ci/v4-uat-evidence-ledger-guard.test.mjs
node .ci/v4-source-regression-suite.mjs
```

These commands check the **declared format and internal consistency of evidence**; they do not read independent artifact bytes, cryptographically verify human signatures or generate clinical/financial outcomes. Any supplied SHA-256 digest must be independently recalculated and verified against the immutable artifact store during actual UAT review. Any UAT promotion must be based on a real, authenticated, controlled exact-candidate runtime and individually reviewed evidence records.

## Remaining ordered operations

1. Through a previously authorized Forgejo account/session, manually dispatch `v4-test.yml` against the exact review head or establish a narrowly scoped existing-token access path; verify all actual job statuses. No token should be pasted into chat or stored in Git.
2. Use a security-authorized test environment to provision **new synthetic secrets only** into a private volatile location, validate the isolated Compose definition, start the candidate API without exposing host ports, and attest GET health/ready SHA and its frontend asset versions.
3. Run actual authenticated/visual cases: 52 risk-selected UAT and 23 policy-independent negatives with signed, hashed, timestamped evidence. Preserve failures as FAIL/BLOCKED until corrected and retested.
4. Resolve the remaining 15 clinical/operational/PSP policy decisions through the appropriate designated human authority. Maintain `PRIMARY_READY=false` until all acceptance gates are independently verified.

**No merge, staging cutover, production deployment, patient data reset or security-credential change is authorized by this document.**
