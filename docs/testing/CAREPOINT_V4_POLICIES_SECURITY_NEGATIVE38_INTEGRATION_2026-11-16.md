# CarePoint V4 — approved policies, npm security and negative UAT evidence integration

**Review date:** 2026-11-16 (UTC).
**Branch:** `integration/v4-policies-nest12-security-20261116`.
**Protection:** source-only isolated Git worktree; no merge into protected `main`, `entorno-v4`, or live V3/V4 environment.

## Provenance and coverage

- Approved policy integration ancestor `68132aa48dd02c87d85a428830ae5415910431ef`: A1 transport qualified same-mode self-accept and staged privacy, B1 dependent refresh invalidation and verified reselection, C1 dependent questionnaire read-only until explicit authority/consent, D1 durable refund reservation and ambiguous PSP outcomes fail-closed.
- Security remediation ancestor `7308fdf2008c9216a6af240441fcffa2dd5af2df`: Next.js 16.4.6, NestJS CLI 12.0.13, Node 22 and locked npm graph; the updated `package-lock.json` and canonical SHA-256 are byte-for-byte identical to this tested ancestor.
- Negative-test evidence ancestor `0fd1e67e57f69a32738685dfba4ae3bbeeec4d79`: 15 policy cases plus 23 independent negative cases, exactly 38 distinct evidence scenarios with fail-closed provenance checks.
- The three ancestors were merged in isolated history. One conflict concerned the source-regression inventory count only; the merged inventory contains **44 source test files**, and the counter was set from the actual inventory, without removing tests.
- No production secrets, `.env`, real patient data or PSP credentials have been included.

## Validation completed so far

| Check | Evidence | Status |
| --- | --- | --- |
| Integrated 44-file source regression suite | `/opt/carepoint-v4/validation/v4-integrated-policy-security-negative38-source44-20261116.log` | **625/625 PASS**, 0 fail, 0 skipped |
| C10 tracked-source security scanner and self-test | `/opt/carepoint-v4/validation/v4-integrated-policy-security-negative38-c10-20261116.log` | **PASS**, 2,032 tracked text files scanned |
| Integrated source policy and security contracts | Tests in `.ci/v4-negative38-unified-coverage.test.mjs`, `.ci/v4-negative23-evidence-intake.test.mjs`, `.ci/v4-approved-policy15-runbook.test.mjs`, `.ci/v4-npm-advisory-patch-contract.test.mjs`, `.ci/v4-nest12-toolchain-contract.test.mjs` | **PASS**, 64 negative UAT contract checks plus 24 security graph contract checks |
| Two exact security SHA builds, audits, and offline workspace regressions | Forgejo <https://forgejo.167.86.92.207.nip.io/netctc/CarePoint-V4/actions/runs/1455> | **PASS**, both source SHAs; not the merged SHA |
| D1 real disposable PostgreSQL 16 acceptance | Forgejo <https://forgejo.167.86.92.207.nip.io/netctc/CarePoint-V4/actions/runs/1458> | **PASS**, seven nested real database cases at source SHA `f2640cecafc9f75a9760d68bc94a400447a8d35d` |
| Merge conflict assessment | Git merge commits and source-regression inventory | **PASS** |
| Protected `main`, active V3/V4 container health | Read-only VPS/Git checks | **UNCHANGED / HEALTHY** |

The security lockfile at this integration point is byte-identical to the NestJS CLI 12 source that passed the complete zero-advisory audit in Forgejo #1455. A separate official CI run at the **final merged integration SHA** is required before calling this candidate source validated.

## Outstanding acceptance and explicitly forbidden promotions

- **52/52 selected clinical UAT cases:** authenticated, role-scoped, real-browser clinical evidence is not established; **0 cases PASS**.
- **38 negative UAT cases:** readiness and synthetic-evidence contracts pass; **0 cases PASS** as authenticated runtime UAT. The 15 approved-policy runbooks and the 23 independent-case intake still reference their historic candidate SHA and must receive exact deployed/frontend API SHA attestations and independent evidence; these historical records were not silently repointed.
- **PSP D2:** provider-specific API/contractual evidence is not yet verified. **D1 remains the mandatory fallback**, preserving PENDING for unknown outcomes and forbidding unverified automatic retries.
- **Live deployment and production:** not authorized and not performed.
- **PR #53:** open, protected-main gate passed, but other legacy workflows have failures and macOS-only jobs lack a compatible runner. Do not merge it automatically or use its results as integrated-candidate acceptance.
- **PRIMARY_READY=false**.

Future exact-SHA CI for this integration must run locked install, Node22 source contracts, whole-workspace build, whole-workspace tests and supply audited reports. This document is an evidence map, **not an approval to deploy or promote UAT cases**.
