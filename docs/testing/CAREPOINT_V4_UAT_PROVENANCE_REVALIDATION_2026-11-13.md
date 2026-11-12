# CarePoint-V4 — historical UAT versus candidate revalidation (2026-11-13)

This is **not** a new functional, authenticated, financial or clinical UAT
execution. It preserves the original UAT evidence while making the missing
new-candidate validation explicit. Do not update any historical PASS to FAIL,
NOT_RUN or UAT_PASS unless the actual historical source and evidence warrant it.

## Four non-interchangeable acceptance programs

1. `ops/test-v4/UAT_PAGE_BY_PAGE.md` records **90 separate historical PASS
   rows** for the V4 deployment commit
   `901d9355d40ab7467a6467c0fae515a1f6db473a`: environment 6, Admin 22,
   Patient 19, Doctor 12, Provider 12 and Transport Provider 19. The original
   ledger remains unchanged, but all **90 require new-candidate revalidation**
   if their results are to be used for the integrated candidate.
2. `docs/testing/v4-negative-regression-inventory.json` and its authoritative
   Markdown negative matrix define **38 separate negative cases**: **23
   policy-independent NOT_RUN** and **15 BLOCKED_POLICY**. Source, Flutter,
   Prisma and public-anonymous checks are not these authenticated cases.
3. The separately requested **52-case live UAT revalidation target** is
   mentioned in source-review checkpoints but its exact case IDs are **not
   established** by these two authoritative ledgers; neither the 90-case
   historical matrix nor the 38-case negative matrix is automatically that
   52-case target. Do not invent or substitute IDs or claim 52/52.
4. Release-1 R7 has an **additional 65-case acceptance contract** recorded in
   `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md` (Patient 18,
   Doctor 14, Other Provider 9, Admin 11, cross-app 12 and WEB-05 1). It is
   also distinct and cannot justify closing the 52, 90 or 38-case program.

## Safe reproducible report

`ops/test-v4/v4-uat-provenance-readonly.mjs` is a read-only CLI taking one
explicit full candidate SHA, with no HTTP, secrets, Git writes or fixture
changes. It parses the historical case rows, negative-case IDs and policy
states, rejects duplicate/forged records and returns JSON that labels every
historical case as **historically PASS but NOT_RUN for this candidate**. It
never writes a new PASS, mutates the original ledger, asserts deployed SHA
identity or accepts a source test as UAT. The separate 52-case program is
reported as `NOT_ESTABLISHED` with no fabricated case IDs.

Run on a checked-out V4 repository with Node 22:

```bash
node ops/test-v4/v4-uat-provenance-readonly.mjs 57b5b667109e2972e59be18657b5996edf639ea4
node --test .ci/v4-uat-provenance-readonly.test.mjs
```

The SHA above is the **test-candidate source revision** at the time of this
report; it does **not** attest that deployed V4 containers serve it. Before
any actual UAT, confirm the served exact commit, disposable fixture ownership,
expected result, authenticated role/consent and policy approval, tester,
time, request/response status and inspectable evidence per case. All 52-case
IDs must be sourced from their own approved acceptance definition.

`main`, `desarrollo`, the recovery tag `candidate-12112026`, existing V3/V4
services and all unrelated VPS installations must remain unchanged. No `.env`,
real PHI or PSP credentials are included.
