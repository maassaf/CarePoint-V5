# CarePoint V4 Negative Regression Matrix Integrity — Design Proposal

**Date:** 2026-11-07 (Asia/Beirut)
**Status:** DESIGN PROPOSAL — awaiting review; no implementation authorization implied
**Source candidate:** `be22b54456b42175edb2269edd5a616f78eea9d3`
**Specification:** `docs/testing/CAREPOINT_V4_NEGATIVE_REGRESSION_MATRIX_2026-11-07.md`
**Implementation files (proposed):**
`docs/testing/v4-negative-regression-inventory.json`,
`.ci/v4-negative-regression-matrix-contract.mjs`,
`.ci/v4-negative-regression-matrix-contract.test.mjs`,
`.github/workflows/v4-test.yml`, and
`docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`.

## Intent

Prevent a security, clinical-master or finance acceptance case from silently
disappearing, being duplicated, or being labeled `PASS` in a document that is
strictly a **specification of unexecuted tests**. The matrix currently has
38 unique cases: 6 transport, 7 patient context, 11 admin measurement-unit,
and 14 finance. Fifteen cases require a prior policy decision. It must be
possible to extend the inventory intentionally without rewriting the
validator or weakening old case coverage.

This feature does not correct application defects, execute clinical UAT,
reconcile PSP refunds, verify evidence files, or grant release readiness.

## Current constraints

- The candidate is already an isolated linked Git worktree; `main`, V3 and
  deployed V4 must not be changed.
- Only the **VPS SSH Gateway** plugin may operate on the user's VPS.
- The observer has Node 18.19.1/npm 9.2.0, no compatible Flutter/PG16
  runner and approximately 12 GiB free; only dependency-free source
  contract tests may be run there. The project itself requires Node
  `>=22.11.0 <25` and npm `>=10` for full testing.
- Keep all code, tests and documentation in English. No `.env` or secrets.
- Git author/committer: `NetCTC <netctc@gmail.com>`.
- No push, PR, merge, DB/PSP call, deployment or capacity-expanding install.

## Implementation approaches

**A. Constrained Markdown parser + versioned JSON case inventory — recommended.**
Maintain the human-readable matrix and add an independent manifest containing
the expected case IDs, policy-required cases and version. A dependency-free
Node contract verifies exact set equality, uniqueness, meaningful table
cells, allowed `NOT_RUN` / `BLOCKED_POLICY` states, the ledger's total and
blocked-state policy invariants. A new case requires an intentional manifest
version and matrix/ledger update. It can run before `npm ci` in the existing
V4 test workflow. Tradeoff: Markdown parsing needs a deliberately narrow,
documented grammar; policy approval records require a later contract.

**B. Canonical structured JSON specifications with generated Markdown.**
Make a typed JSON record authoritative, with a generator for the existing
human-readable matrix. Easier to attach case variants, approved policies and
execution results later, but requires migration, generator maintenance and
more files/workflow changes now.

**C. Fixed checksum or only regex/count assertions — not recommended.**
A checksum rejects harmless prose edits; count-only checks miss duplicates
and same-count replacements. Both provide poor diagnostics and do not
protect the actual acceptance inventory.

## Proposed A contract

1. Read a versioned JSON manifest `{schemaVersion: 1,
   inventoryVersion: 1, cases: [{id: "TR-NEG-01", requiresPolicy: true}, ...]}`
   that independently lists exactly the existing 38 IDs and the 15 cases
   currently requiring policy approval. Each ID must satisfy
   `^(TR|PAT|ADM|FIN)-NEG-[0-9]{2}$`. Derive total from `cases.length`, not a
   hardcoded count. Any addition/removal requires a deliberate manifest
   version bump, matrix/ledger synchronization and independent diff review;
   automated checks alone cannot prove a coordinated deletion was intended.
2. Parse only recognized four-column case rows in the exact sections
   `Transport patient disclosure`, `Patient context and questionnaires`,
   `Clinical metric units`, and `Refund durability and financial consistency`
   (matching their full current `##` headings). Each case table has headers
   `Case`, `Synthetic fixture/action`, `Proposed assertion` or
   `Required assertion`, and `State`. Reject duplicate sections, malformed
   headings/table headers, case-like rows outside these sections, unsupported
   row delimiters, and missing or empty fixture/assertion/status cells.
   Whitespace-only values count as empty. Tolerate CRLF, row reordering and
   benign prose references without counting them.
3. Reject duplicate, missing or unrecognized IDs. Require a case-sensitive
   status value of `NOT_RUN` or `BLOCKED_POLICY`, never PASS/FAIL/BLOCKED.
4. Keep every `requiresPolicy: true` case at `BLOCKED_POLICY` in this first
   slice. Approval records and transitions to `NOT_RUN` are **deferred** until
   a separate, approved schema exists. A textual claim that something is
   "approved" must not authorize a state transition.
5. Verify the release ledger's single anchored statement
   `defines **<N> unexecuted**` for the companion matrix matches the
   manifest-derived count. Any contract violation must exit nonzero with
   a useful ID/line diagnostic. Success prints `SPEC_CONTRACT_PASS` with
   explicit `humanUatExecuted=false` and `productionAcceptance=false`.
6. Test the validator against realistic corrupted in-memory fixtures:
   missing/duplicate/replaced IDs, unknown states including forged PASS,
   malformed rows, policy state downgrade, wrong ledger count, and a valid
   reordered/CRLF case. Fail with a named error and offending case ID.
7. Add an additive pre-dependency source-contract step to
   `.github/workflows/v4-test.yml`; do not alter its protected branches,
   other test commands or runtime behavior. Actual Forgejo Actions execution
   remains unverified until authorized publishing and runner access exist.

## Evidence boundary and review focus

- Existing `release-uat-evidence-contract.mjs` defines a separate R7
  65-case execution contract. Do not merge this matrix into it or mistake
  its 65 `UAT-*` IDs for the 38 `*-NEG-*` IDs.
- A PASS word in explanatory prose or an evidence-field example must not be
  misread as a case status; a forged `| ... | PASS |` row must fail.
- A duplicate replacing a deleted ID must fail even when total remains 38.
- A policy-blocked case cannot become executable merely by changing a cell.
- Any future `PASS|FAIL|BLOCKED` run record requires a separate evidence
  schema and actual execution on an isolated compatible environment; this
  design intentionally does not implement it.
- CI source-contract green cannot be represented as clinical UAT or release
  approval. Reviewer must independently inspect the diff and test output.

## Acceptance boundary

Approved approach A would authorize only additive validator, fixtures,
manifest and CI wiring in this candidate worktree. Tests must demonstrate
a genuine RED for a missing validator rule before GREEN, then a broader
contract suite. If that runtime is denied or unavailable, stop at the
design/plan stage rather than claiming a passing implementation.

**Decision requested:** approve approach A (recommended) or choose approach B.
