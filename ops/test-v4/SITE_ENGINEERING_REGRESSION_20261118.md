# CarePoint-V4 — Engineering Evidence Ledger (2026-11-18)

## Purpose and boundaries

This is **technical regression evidence**, not independent clinical UAT acceptance or a release approval. It associates repeatable engineering checks with the closeout Site subtask backend:BAC-07.02 (Regression / CI backport). Its purpose is auditable traceability without exaggerating completion percentages.

The Site's historical progress percentage and UAT case statuses remain unchanged pending separate clinical acceptance and independent review.

## Verified technical suites

| Suite | Result | Scope |
| --- | ---: | --- |
| Canonical / Site JavaScript | 25/25 PASS | 52-case mapping, environment IDs, digest, evidence gates |
| Backend canonical rules | 10/10 PASS | Authorization, hashes and revision conflicts in synthetic SQLite |
| Owner-approved catalog import | 6/6 PASS | Non-admin refusal and no silent revocation in synthetic SQLite |
| Synthetic authenticated HTTP | 21/21 PASS | Cookies, sessions, CSRF and role-based access |
| Backend role/evidence regression | 23/23 PASS | Upload/download integrity, immutable audit log, concurrency |

**85/85 technical tests passed.** The bounded runner uses two workers and checks that the live Site database stays unchanged throughout testing.

Evidence: SITE_ENGINEERING_REGRESSION_20261118.json.

SHA-256: 61e6b99fe20f424bc489d9bff10a2d715bfefffeec1bed3d1f0c8c17d8b6c731.

To reproduce in a fresh isolated worktree:

    PYTHONDONTWRITEBYTECODE=1 python3 -B ops/test-v4/v4-technical-regression-evidence.py --record

The runner refuses to overwrite an existing report.

## Governance

- D001 approved canonical definitions: 52 cases, four environment checks.
- D001 approval reference: CAREPOINT-V4-D001-20261118-OPTION-A-CANONICAL52-49d44a1c.
- Target Site subtask: backend:BAC-07.02. The evidence attachment requires an exact SHA-256 check.
- Independent reviewer: **NOT ASSIGNED**. Verification state: **NOT_VERIFIED**.
- UAT clinical acceptance: **0/52 PASS**. PRIMARY_READY: **BLOCKED**.
- Public V4 API and isolated D002 F3 selected candidate have distinct SHAs.
- Engineering evidence is not permission to promote a branch, upgrade production services or bypass residual risks.

## Site evidence linkage verified

At Site workspace revision **5**, the exact report was uploaded to the nonclinical
Site as text evidence and linked to the technical subtask backend:BAC-07.02:

- Evidence ID: EV-b2ea26755821462c226519286c2ec245
- SHA-256: 61e6b99fe20f424bc489d9bff10a2d715bfefffeec1bed3d1f0c8c17d8b6c731
- Audit events after linking: 8
- Evidence files after linking: 2
- Technical subtask verification remains HISTORICAL_ONLY
- Technical subtask historical progress remains 92.0%
- Current clinical UAT acceptance: 0/52
- Backup of revision 5 with two evidence files verified by isolated extraction and SQLite integrity check

The upload was performed by a named owner-authorized maintenance actor, not a
clinical tester or independent reviewer. The procedure is idempotent. No
subtask was marked VERIFIED and no release gate was promoted.

An evidence attachment can increase traceability artifacts in the Site, but
must not increase evidence-accredited progress until an independent reviewer
validates the evidence.
