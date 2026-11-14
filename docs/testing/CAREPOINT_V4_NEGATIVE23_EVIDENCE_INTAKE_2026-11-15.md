# CarePoint V4 — 23 policy-independent negative cases: synthetic evidence intake

**Candidate:** `68132aa48dd02c87d85a428830ae5415910431ef` (`integration/v4-approved-policies-a1-b1-c1-d1-20261114`).
**Branch:** `test/v4-negative23-evidence-intake-20261115`.
**State:** evidence intake **PREPARED**, original 52 clinical UAT **0 PASS**, all 38 negative UAT **0 PASS**, `PRIMARY_READY=false`. No real authenticated HTTP, browser, PostgreSQL or PSP integration was executed by this intake development.

The authoritative 38-case negative inventory contains **23 policy-independent** tests and 15 **policy-dependent** tests. No case is omitted or reclassified. The existing source case plan is `docs/testing/CAREPOINT_V4_23_NEGATIVE_CASES_EXECUTION_PLAN_2026-11-13.md`; the policy-dependent group uses the separately approved A1+B1+C1+D1 runbook.

## Files and use

- `docs/testing/v4-negative23-evidence-intake-2026-11-15.json`: a source-controlled **empty**, exact-SHA, synthetic-only evidence intake template for exactly 23 case IDs.
- `ops/test-v4/v4-negative23-evidence-intake.mjs`: read-only verifier of those case IDs, source and historical provenance, role, synthetic fixture, reviewer independence, evidence references and absence of UAT promotion.
- `.ci/v4-negative23-evidence-intake.test.mjs`: 38 tests, including acceptance of a **synthetic example** that is *not* a real execution, and rejection of fabricated PASS, missing cases, mixed source SHA, changed historical ledger, absent HTTP/DB evidence and real PHI or payment secrets.

Verify locally using `node ops/test-v4/v4-negative23-evidence-intake.mjs` and `node --test .ci/v4-negative23-evidence-intake.test.mjs`. Both are read-only validation calls; no database access or user credentials are required.

## Intake workflow for later authenticated UAT

1. Confirm official Forgejo CI PASS at the **exact integrated source SHA** and verify that an independently isolated synthetic API and relevant clients are serving that same SHA. Old CI runs of other commits cannot satisfy this requirement.
2. For each of the 23 cases, execute a real negative HTTP request or role-scoped user journey on the disposable environment. Collect immutable sanitized raw HTTP and separate DB snapshot or audit record; frontend cases additionally require a matching client SHA. Never attach real PHI, authentication tokens, payment credentials or real PSP commands.
3. Record `SUBMITTED` intake status, actor role, synthetic fixture, exact served API/frontend SHA, timestamp, independently named reviewer, environment attestation digest and at least a hashed HTTP trace plus one DB/audit proof. The `NEEDS_CORRECTION` state retains the same evidence standards.
4. The verifier can accept a **structurally complete evidence submission** but **never marks a clinical/negative UAT case PASS**. Humans must independently review runtime proof and authorize any new exact-SHA UAT ledger transition under the separate release gate.
5. The previous `docs/testing/v4-uat52-36e92aff-evidence-ledger-2026-11-14.json` remains unchanged and bound to its original SHA `36e92aff1e63195c8146eeabd7abab5c784ee774`.

## Current coverage and limits

- Transport: **2** independent cases; privacy-preserving discovery, wrong-mode and suspended responder denial.
- Patient dependent context: **4** independent cases; cross-patient access, revocation and stale UI/network suppression.
- Admin measurement unit/activation: **11** independent cases; invalid mutations, atomic state changes and concurrent activation.
- Finance: **6** independent cases; immutable captured-refund reservation, provider scoping and deterministic test-only PSP behavior.

The intake does **not** establish a signed real served-source attestation, live login/MFA, Prisma/PostgreSQL serializability, transport dispatch behavior or a provider-verified PSP contract. The 15 policy-dependent cases, the 52 selected clinical UAT and D2 remain subject to their own unresolved release checks. Source tests and a synthetic example are not evidence of actual case execution.
