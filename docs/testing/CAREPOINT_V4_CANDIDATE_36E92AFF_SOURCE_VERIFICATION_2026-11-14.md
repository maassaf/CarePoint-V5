# CarePoint-V4 candidate source verification — 2026-11-14

## Source identity and execution boundaries

- Candidate: `36e92aff1e63195c8146eeabd7abab5c784ee774`.
- Candidate ref: `feature/v4-uat-gate-combined-20261114`.
- Isolated review worktree: `review/v4-uat-verification-20261114`.
- No merge, deployment, database mutation, production service change, V3 modification, or protected branch update was performed.
- All checks were bounded; the full test runner used cached `node:22-bookworm`, network disabled, a read-only repository mount, 0.65 CPU, 768 MiB memory, a PID limit, and an ephemeral /tmp.

## Verified evidence

| Check | Observed result | Evidence on VPS |
| --- | --- | --- |
| UAT 52-case selection, provenance and SHA preflight contracts | 21 PASS / 0 FAIL | Direct Node contract run, 2026-11-14 |
| Flutter offline web bundle and transport disposal source contracts | 40 PASS / 0 FAIL | Direct Node contract run, 2026-11-14 |
| Full source regression (34 source-test files, Node 22.23.3) | **478 PASS / 0 FAIL** | `/opt/carepoint-v4/validation/v4-source-regression-node22-36e92aff-20261114-r2.log` |
| Tracked-file repository security pattern scan | **PASS, 1,997 files** | `/opt/carepoint-v4/validation/v4-repository-security-scan-36e92aff-20261114-r2.log` |
| Synthetic identity package build and unit tests (Node 22) | **32 PASS / 0 FAIL** | `/opt/carepoint-v4/validation/v4-identity-node22-synthetic-36e92aff-20261114.log` |
| Synthetic PHI envelope-encryption package build and unit test (Node 22) | **1 PASS / 0 FAIL** | `/opt/carepoint-v4/validation/v4-security-node22-synthetic-36e92aff-20261114.log` |
| Read-only deployed API exact-SHA preflight | **BLOCKED / fail-closed** | Expected `36e92aff1e63195c8146eeabd7abab5c784ee774`; observed `e8f29e5effe125c8304f76b2cb67858e4c8e0cdd` |
| Forgejo official CI for exactly `36e92aff` | **NO MATCHING RUN FOUND** | Read-only `action_run` lookup, 2026-11-14 |
| Older Forgejo CI candidate `fc2ed0eb` | One `v4-test.yml` row with stored status code `1` | This run must not be attributed to `36e92aff` |

The 21- and 40-case contract checks overlap the full 478-case suite and must not be added to the full count.

The 32 identity and one PHI-encryption unit tests were separately built and executed in isolated package copies using Node 22, network-disabled containers and synthetic data. They provide additional library-level coverage, not evidence of a deployed Patient sign-in or real clinical-data workflow.

The first local regression attempt used Node 18 without required project dependencies and had 11 module-loading failures. A second Node 22 attempt had a single missing `js-yaml` dependency. The third execution, using the exact dependency versions from the lockfile, passed all 478 source tests. Test-only dependencies are isolated in `/opt/carepoint-v4/validation/v4-tsdeps-20261114`: TypeScript 5.9.3, js-yaml 4.3.2, minimatch 3.1.5, @types/node 24.13.3 and undici-types 7.18.2. No `.env` or credential was copied into the test container.

## Acceptance state — not yet satisfied

- Risk-selected 52-case clinical/operational UAT: **0 newly verified PASS**; candidate cases remain NOT_RUN/BLOCKED until exact served API and client revisions can be attested.
- Historical 90 page-level PASS: preserved as historical evidence only; not carried over to this candidate.
- Separate 38 negative cases: 15 BLOCKED_POLICY and 23 not executed; none promoted to PASS.
- Live Flutter build/rendering, positive Patient sign-in with synthetic fixtures, authenticated clinical workflows, browser visual evidence and operational integration: **not verified for this candidate**.
- `PRIMARY_READY`, deployment approval and production release acceptance: **NOT ESTABLISHED**.

The static security scanner is a source-pattern safety gate, not a replacement for runtime security, clinical acceptance, or a penetration test. Source regressions do not establish deployed identity.

## Next independent closure actions

1. Preserve the existing production, V3, active V4 test and protected branches. Use a separately authorized resource-bounded candidate laboratory to serve this exact revision without replacing any existing deployment.
2. Attest exact API, frontend JavaScript, mobile web bundles and relevant service revision identities before invoking authenticated UAT.
3. Run a synthetic positive Patient login/logout and revocation path, then the 52-case candidate ledger with screenshots and role/consent evidence, recording PASS/FAIL per case.
4. Obtain a green Forgejo CI execution for exactly the candidate SHA; a green workflow from `fc2ed0eb` is not transferable.
5. Revisit the 23 policy-independent negative cases and request the necessary decisions for the remaining 15 policy-dependent cases separately.

This checkpoint records work actually performed on 2026-11-14 and does not imply that any subsequent CI, staging or clinical UAT work was executed.
