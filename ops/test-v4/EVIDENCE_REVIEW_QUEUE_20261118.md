# CarePoint-V4 — Review-only Technical Evidence Queue

Date: 2026-11-18 UTC
Status: DRAFT_QUEUE_NO_AUTOMATED_APPROVAL

## Scope

This module reconciles independently created engineering reports against the
nonclinical CarePoint-V4 closeout Site's declared subtask IDs. It is a
**review-only** process: it does not connect to an authenticated Site API, make
network calls, upload evidence, authorize a release, or modify any record.

The generated V4_ENGINEERING_EVIDENCE_REVIEW_QUEUE_20261118.json holds exactly
four pending review entries:

| Source | Site subtask | Classification |
| --- | --- | --- |
| 85/85 technical regression | backend:BAC-07.02 | ENGINEERING_TEST_PASS_UNREVIEWED |
| Site V20 deployment attestation | docs:DOC-03.02 | OPERATIONAL_PROOF_UNREVIEWED |
| Private selected F3 preflight, 7/7 HTTP | backend:BAC-07.01 | PRIVATE_API_PREFLIGHT_UNREVIEWED |
| Canonical F3 52-case worksheet | uat-agent:AGE-05.02 | PLANNING_NO_TEST_RUN |

Each input has a recorded SHA-256, schema, purpose and exact target subtask. The 2026-11-18 generator also pins all four trusted input file SHA-256 digests and the exact Site seed SHA-256. Any changed input is rejected until a fresh, independently reviewed source generation is defined.
The generator checks known source types and the Site's inventory. It rejects
tampered served identities, fabricated clinical PASS, missing Site targets,
unreviewed source claiming a reviewer, or production cutover claims.

The 85/85 regression report has **already been attached** to BAC-07.02 by a
separate, audited and idempotent maintenance action. The review queue does not
duplicate that attachment; it tracks its outstanding independent review and
proposes where the remaining technical sources could be considered.

All four queue entries are explicitly PENDING_INDEPENDENT_REVIEW.
The original historical percentage remains unchanged. Clinical UAT remains
0/52 PASS, and PRIMARY_READY stays blocked.

## Reproduction

Run the generator with these five source inputs in order, followed by a new
output JSON path:

    node ops/test-v4/v4-engineering-evidence-queue.mjs \
      SITE_SEED.js REGRESSION.json CLOSEOUT.json F3.json WORKSHEET.json OUTPUT.json

Run the pure validation suite:

    node --test ops/test-v4/v4-engineering-evidence-queue.test.mjs

The generator will not overwrite existing outputs. The tests include 10
positive and negative cases. No credentials, tokens, .env files or real patient
data are required.

## Remaining acceptance

An independent reviewer must evaluate each source and evidence provenance
before any Site subtask is marked VERIFIED. Actual clinical acceptance requires
authenticated journey evidence, matching candidate and frontend identities,
tester/reviewer separation, immutable evidence digests and explicit release
gates. This queue intentionally does not implement those writes.
