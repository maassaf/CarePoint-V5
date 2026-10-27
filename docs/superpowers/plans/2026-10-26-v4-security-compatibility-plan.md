# CarePoint V4 Security Compatibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clear inherited Node CI security findings with minimal compatibility impact on CarePoint V4 while preserving the P0 refund safety patch.

**Architecture:** Isolated current UAT PR worktree; first prove existing dependency audit failure, then update exact vulnerable dependency entries and regenerate the lockfile, verify artifacts and smoke tests, and only afterward publish PR changes. No deployed service mutation.

**Tech Stack:** Node 22, npm 10, NestJS, Next.js 16, Prisma, Forgejo CI, Docker.

**Spec:** `docs/superpowers/plans/2026-10-26-v4-security-compatibility-design.md`

## Global Constraints
- Three recovery tags already created and remote-verified before any modification.
- Preserve `main`, `entorno-v4`, `v4/development`, V3, UAT Docker containers and LIVE.
- Do not run `npm audit fix --force`; avoid unrelated package upgrades or behavior changes.
- All operations in isolated linked worktree; do not publish changes before verification.
- Keep PR #49 financial tests and checkout commit lineage intact.

## Review Focus
1. An unrelated package version shift can break runtime imports: inspect lockfile diff and package graph.
2. Admin Next upgrade could affect page navigation or RTL: build and Admin contracts.
3. Transitive Multer/body-parser upgrades can affect uploads and JSON input: run API contracts and smoke.
4. Security audit may remain red due newly reported advisories: confirm exact audit severity and exit.
5. CI can skip jobs when lacking `ci-full`: verify actual job conclusions, never count skipped jobs.

---

### Task 1: Confirm scope and baseline

**Files:** Read-only `package.json`, `apps/admin/package.json`, `package-lock.json`, `.github/workflows/ci.yml`.

**Interfaces:** Consumes existing pinned versions and security advisory versions. Produces exact allowed dependency-change list.

- [ ] Verify tags and HEAD are unchanged.
- [ ] Read dependency graph and source usage of vulnerable APIs.
- [ ] Run isolated `npm audit --audit-level=moderate` and record expected failing package set (RED).
- [ ] Confirm no broader feature changes are necessary before applying dependency patches.

### Task 2: Apply minimally scoped dependency remediation

**Files:**
- Modify: `apps/admin/package.json`
- Modify: root `package.json` overrides
- Modify: `package-lock.json`

**Interfaces:** Produces direct Next version `16.4.3`, transitive override floors for `multer=2.5.0`, `body-parser=2.4.0`, `fast-uri=3.1.9`, locked npm dependency graph.

- [ ] Change direct and override declarations only in isolated worktree.
- [ ] Regenerate lockfile under Node 22/npm 10 without forced audit fixes.
- [ ] Assert intended patched versions in lockfile, inspect diff for unrelated upgrades.
- [ ] Re-run isolated `npm audit --audit-level=moderate` and confirm GREEN or document new blockers.

### Task 3: Verify compatibility

**Files:** Reuse repository test and smoke suites, no unapproved source behavior edits.

**Interfaces:** Consumes locked dependency graph. Produces test/build evidence.

- [ ] Clean-install dependencies in isolated test container.
- [ ] Build packages `contracts`, `identity`, `security`, API and Admin.
- [ ] Run targeted 28 financial/telehealth regression tests and source 115/115 smoke.
- [ ] Run compiled 113/113 smoke and Admin navigation/UI contracts.
- [ ] Inspect differences in output and investigate regressions before commit.

### Task 4: Publish only verified results

**Files:** Verified dependency files and docs in the UAT candidate.

**Interfaces:** Produces a reviewable commit on PR #49 only after satisfactory tests.

- [ ] Review final `git diff --check` and scope.
- [ ] Commit isolated remediation.
- [ ] Push to existing PR #49 using stored Forgejo credential, not SSH or main.
- [ ] Confirm lightweight, Node, Flutter and repository security jobs actually execute and pass; CodeQL is GitHub-only.
- [ ] Do not merge or deploy before all mandatory controls are green and rollback preparation is checked.
