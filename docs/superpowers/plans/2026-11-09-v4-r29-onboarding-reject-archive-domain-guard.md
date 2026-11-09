# R29 Onboarding Rejection Archive Domain Guard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fail closed on absent/misclassified provider during onboarding rejection before credential archive or terminal status updates.

**Architecture:** Add one approval-equivalent transaction-local provider/domain guard to `reject`; retain all valid rejection orchestration. Use dependency-free Node18 actual-method extraction and fake collaborators for bounded RED/GREEN with no live Nest/DB, clearly labeled as simulation.

**Tech Stack:** TypeScript/Nest service source; `node:test`, `node:assert/strict` and Node built-ins, Node v18.19.1 available on isolated candidate.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-r29-onboarding-reject-archive-domain-guard.md`

## Global Constraints

- Only VPS SSH Gateway plugin node `vps-limited` for candidate `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`; baseline `771cff1`. Check branch/HEAD/status before any edits. No direct SSH, V3, secrets, `.env`, DB/API, Docker, packages, Node installation, push, merge or deploy.
- Modify **only** `services/api/src/modules/onboarding/persistent-onboarding.service.ts` (transaction reject block); create **only** `services/api/scripts/v4-onboarding-reject-archive-contract.test.mjs` and this R29 spec/plan. Existing test scripts unchanged.
- Do not open/change/stage the three pre-existing user-dirty paths `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. Root alone stages and commits after independent review.
- No Flutter/Next/Nest/PostgreSQL runtime claim from source-only Node18 checks. Imported service execution, persistence/rollback, live UAT are NOT_RUN.

## Review Focus

1. Null provider: reject without calling archive, update, history, revoke or success audit.
2. Wrong provider class (both directions): same fail-closed result; not the wrong provider's status/credentials.
3. Valid match: all original archive/status/history/terminal/revocation/audit semantics and transaction collaborator identity unchanged.
4. Both review states and both classes, note/permission/id state checks, pre-rejected provider history, archive failure and exact conflict message.
5. Extraction uses actual method body with unique anchors and **zero body transformations**; real guard-removal mutation after GREEN fails by assertion, not parsing; no user-dirty/other files touched.

---

### Task 1: Guard Reject Transaction and Pin Behavior

**Files:**
- Modify: `services/api/src/modules/onboarding/persistent-onboarding.service.ts` (reject transaction only).
- Create: `services/api/scripts/v4-onboarding-reject-archive-contract.test.mjs`.
- Read-only references: `sdd/r29-archive-service-review.md`, `sdd/r29-archive-test-feasibility.md` and `docs/superpowers/plans/2026-11-09-v4-r28-provider-archive-negative-gate.md`.

**Interfaces:**
- Consumes `reject(principal: AuthPrincipal,onboardingId: string,note?: string)`, `this.prisma.$transaction`, `tx.provider.findUnique`, `this.archiveOnboardingCredentials`, `ConflictException`, `this.auth.revokeAll` and `this.audit.write`.
- Produces no new public API; missing or class-mismatching provider raises existing domain conflict before any transaction write.

- [ ] **Step 1: Implement strict failing Node tests only.** First read **fresh working-tree** production source and verify no unexpected candidate drift; record baseline HEAD, exact production source SHA-256 and test SHA-256. Extract exact unique start marker `  async reject(principal: AuthPrincipal, onboardingId: string, note?: string) {` to unique `\n  async approve(` marker; verify closed-method suffix, replace signature only, compile untouched body and invoke via `.call(fakeReceiver, ...)`. Fail closed on ambiguity and assert no hidden TypeScript body rewrite. Fake `tx` identity, provider lookup, history and onboarding writes, archive arguments, posttransaction revocation/audit and exception classes. Negative matrix **DOCTOR/OTHER_PROVIDER × PENDING_REVIEW/REQUEST_CHANGES × missing/opposite class**; assert conflict message and *zero* unsafe writes/side effects. Include matching/archive-failure controls and note/state/no-record/pre-rejected cases. Stub permission explicitly without claiming RBAC tests.
- [ ] **Step 2: Run meaningful RED.** `node --test services/api/scripts/v4-onboarding-reject-archive-contract.test.mjs` against unchanged source. Expected exit nonzero due to 8 negative **behavioral assertions**, not missing loader/anchor; record count and stdout. Do not edit production before this evidence.
- [ ] **Step 3: Minimal fix.** Inside reject's `this.prisma.$transaction`, immediately after transaction-local `provider.findUnique`, insert `if (!provider || provider.class !== record.kind) throw new ConflictException("Provider domain does not match onboarding.");` and remove only the redundant `if (provider)` wrapper while retaining archive/provider/history bodies, terminal onboarding update and posttransaction work. No `approve` or helper edits.
- [ ] **Step 4: GREEN and mutation sensitivity.** Rerun unchanged focused test and record updated source SHA-256 while test SHA-256 stays unchanged from RED. Then in a **non-writing copy of the actual file string** remove only the new guard (require exactly one replacement and prove changed input string), execute the **unchanged** negative behavior assertions to prove a direct expected conflict/zero-write failure with nonzero exit and no cancellations/skips. The test must not merely parse-fail after mutation. Record mutated input hash and exact commands/outcomes. Ensure positive controls fail if rejection is unconditional; no database mock may be reachable through root-client writes.
- [ ] **Step 5: Cross-domain regression gate.** Run the prior exact ten Node script list from `docs/testing/CAREPOINT_V4_TWENTY_EIGHTH_WAVE_SOURCE_GATE_2026-11-09.md` together with this new script. Record exact count, Node runtime, zero failures, scoped `git diff --check` and status. If existing tests fail, diagnose without scope expansion; halt for coordinator decision before editing another production file.
- [ ] **Step 6: Independent review, root-only integration.** Reviewer examines actual diff and tests, copies/transactions semantics, mutation proof, and evidence limitations; implementer makes reviewer-approved fixes within two owned source files. Root stages/commits exactly four authorized R29 paths only after PASS. No remote branch push, merge or deployment.

## Handoff

Prior evidence predicts a defensive consistency gap, not a proven normal-flow incident. The plan intentionally strengthens rejection to follow approval's already-established domain invariant. It never claims the absence of database write from a fake transaction proves rollback or persisted evidence retrievability; those remain separate release gates.
