# CarePoint V4 — FIN-01 unverified PSP refund status policy CI gate

- Date: 2026-11-12
- Branch: `candidate/v4-finance-refund-policy-20261112`
- Base: `7cefabe` (unreleased cumulative V4 source candidate)
- Status: FINANCE_PROVENANCE_SOURCE_GATE_PASS; FIN-01 RUNTIME/RELEASE OPEN.

## Source policy and safe boundary

Recovered the isolated, provider-neutral refund-status decision helper
and its tests from `audit/fin-refund-state-contract-20261103` (`b1f04f8`),
without importing its in-progress `billing.service.ts` reservation and
settlement changes. The helper never treats unverified provider metadata,
status text, "signed" flags, timeouts, not-found replies or errors as an
authoritative terminal refund result; while a trusted local row is
PENDING it instructs DO_NOT_RELEASE and VERIFY_PROVIDER, not a status
transition. Invalid record shapes require MANUAL_REVIEW.

Added an unconditional pre-install V4 `node-build` step:
`node --test services/api/scripts/finance-refund-reconciliation-policy-smoke.mjs`
directly after ADM-02 and before `npm ci`. Updated the existing
negative matrix and ADM-02 workflow order checks, and added a
fail-closed anti-bypass workflow test for missing, conditional, ignored,
renamed, shell-bypassed, duplicate and misordered policy steps.

This is a **source policy gate**, not a wired PSP reconciliation process:
`decideUnverifiedRefundStatus` has no production callers yet.
The separately existing WIP billing branches remain isolated.
FIN-01 still requires a documented, authenticated PSP result lookup,
monotonic settlement state machine, once-only financial ledger and
invoice reconciliation in disposable PostgreSQL and negative crash tests.
No success or failure may be inferred from untrusted metadata.

## Bounded evidence on source-only Node 18 environment

- Focused refund policy helper: **8/8 PASS**.
- Mandatory CI workflow gate test: initial RED **0/8 PASS** because
  the step was missing; after wiring **8/8 PASS**, including mutations
  which detect bypasses.
- Combined safety/contract suites including the 8+8 finance checks:
  **209/209 PASS**.
- Independent Admin/Patient/API source regression suite:
  **105/105 PASS**. Total: **314/314 source-only checks**.
- Existing isolated WIP refund reservation and partial-settlement
  in-memory tests: **9/9 PASS** in their OWN worktree. They were not
  cherry-picked or approved for production and are not part of the
  combined 314 checks.
- Git whitespace check: PASS.

Node 22 application build, TypeScript full typecheck, real PSP, Nest
HTTP, PostgreSQL durable settlement, 52-case live UAT and Forgejo
Actions runtime have NOT_RUN or remain unverified here. The 38
separate negative regression specification cases are still unexecuted.

No live payment, invoice, customer data, .env/secret, V3, production
database, deployed service, protected branch or port was touched.
