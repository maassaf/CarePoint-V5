# CarePoint V4 — unified negative UAT evidence readiness (38 cases)

**Status:** Source-level and structural readiness, not authenticated UAT.
**Source baseline:** `68132aa48dd02c87d85a428830ae5415910431ef`.
**Integration branch:** `test/v4-negative38-unified-evidence-20261115`, based on the separately published policy-15 and independent-23 branches.
**Clinical UAT:** **0/52 PASS**. **Negative UAT:** **0/38 PASS**. **PRIMARY_READY=false**.

## Coverage and anti-duplication

The authoritative 38-case inventory is partitioned into exactly two nonoverlapping groups.

| Group | Cases | Preparation and immutable evidence basis |
| --- | ---: | --- |
| A1+B1+C1+D1 policy-dependent negatives | 15 | `docs/testing/CAREPOINT_V4_APPROVED_POLICY15_AUTHENTICATED_UAT_RUNBOOK_2026-11-14.md`; `ops/test-v4/v4-policy15-uat-readiness.mjs` |
| Policy-independent negatives | 23 | `docs/testing/v4-negative23-evidence-intake-2026-11-15.json`; `ops/test-v4/v4-negative23-evidence-intake.mjs` |
| **Total** | **38** | `.ci/v4-negative38-unified-coverage.test.mjs` checks the exact partition and tests missing, duplicated, reclassified and unknown cases |

There are **no actual runtime evidence submissions** in this source snapshot. The original clinical/negative evidence ledger is preserved at its historical candidate SHA `36e92aff1e63195c8146eeabd7abab5c784ee774`; it must not be rebound to the newer source without a new authenticated UAT execution.

## Executable preparation and limitations

- Exact coverage preflight: `node --test .ci/v4-negative38-unified-coverage.test.mjs` — **9/9 PASS** under source-only validation.
- The policy-dependent preflight verifies the selected A1/B1/C1/D1 decisions, case membership and absence of fabricated PASS.
- The 23-case intake requires a synthetic actor, an independently named reviewer, exact serving SHA, immutable sanitized HTTP trace and DB/audit evidence for submissions. A structurally accepted packet **still cannot grant UAT PASS**.
- The combined source-regression inventory will include both branches' tests and the unified partition test. Its success must be confirmed by an actual Node 22 offline run and corresponding log before claiming whole-suite PASS.
- No live patient data, production PSP, deployment, database migration, rollback, merge into `main`, `entorno-v4`, V3, or active V4 has been performed.
- D2 requires verified PSP-specific contractual behavior and retains conservative D1 as fallback. Synthetic PSP responses and CI green status are not actual payment settlement proof.

## Release gates that remain open

1. An authenticated, exact-SHA isolated API/clients runtime with protected synthetic identities and independently verified resource separation.
2. Real HTTP/Flutter/browser negative execution for each of the 38 test cases, plus separate 52-case selected clinical UAT and independent reviewer approval.
3. D1 disposable PostgreSQL acceptance on the repo-scoped financial runner, currently prepared but **NOT_RUN**.
4. Separate contractual PSP verification for D2; unknown external outcomes remain `PENDING` under D1.
5. Protected-main CI repair branch `ci/v4-register-d1-workflow-main-20261115`, still unmerged. Opening a PR would trigger at least 15 legacy unfiltered workflows and 19 jobs, so runner safety needs its own approved change.

**Result interpretation:** Combined-source test and security PASS, even when achieved, prove implementation/control readiness only. They are not evidence of `PRIMARY_READY`, live UAT completion or production release.
