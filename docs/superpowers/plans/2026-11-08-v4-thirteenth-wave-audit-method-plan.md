# CarePoint V4 Safe Audit Method Label Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Display allowlisted HTTP method context for denied API-route events in Admin Security Operations without exposing sensitive route content.

**Architecture:** A pure client-side label helper receives only already projected security event fields, fail-closes on unsupported methods, and preserves original target labels for other events. The Admin card calls that helper in place of its current target fallback.

**Tech Stack:** Next.js TypeScript, ESM `.mjs` helper and declaration, Node 18 `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-thirteenth-wave-audit-method-design.md`

## Global Constraints

- Work only in the existing isolated candidate branch/worktree; do not touch V3, live services, deployed configuration, or `.env`.
- Write only `apps/admin/components/SecurityOperations.tsx`, new `apps/admin/lib/security-event-target-label.mjs`, new `apps/admin/lib/security-event-target-label.d.mts`, and new `apps/admin/scripts/v4-security-event-target-label.test.mjs`.
- Preserve every existing target pseudonym/fallback, workspace contract, sorting, action, result, severity, pagination, two-column responsive layout and auth permissions.
- Never expose request URLs, IDs, tokens, raw metadata or permissions. Only exact uppercase `GET/POST/PUT/PATCH/DELETE` methods, and only for denied API route event shape.
- Never read or edit `.ci` files, existing dirty UAT ledger, forbidden auth smoke or workflow. No installs, sudo, Docker, push, deploy or live routes. Supported Node22, Next build, DB/runtime UAT are NOT_RUN.

## Review Focus

1. API-route `AUTHORIZATION_DENIED` method `GET` renders `GET · API_ROUTE`.
2. Missing, lowercase, unknown or suspicious method strings do not appear; no URL or secret metadata is included.
3. Non-route events and non-denied route events retain original label or pseudonym.
4. Null/undefined targetRef falls back to objectType; an empty-string targetRef retains the existing nullish-coalescing display behavior.
5. Integration changes only event target label; layout, filters, paging and locale copy are untouched.

## Task 1: Audit event safe target label

**Files:**
- Create: `apps/admin/lib/security-event-target-label.mjs`
- Create: `apps/admin/lib/security-event-target-label.d.mts`
- Modify: `apps/admin/components/SecurityOperations.tsx` import and event target expression
- Test: `apps/admin/scripts/v4-security-event-target-label.test.mjs`

**Interfaces:** `securityEventTargetLabel(event)` accepts `{objectType:string, action:string, result:string, targetRef:string|null, indicators?:Record<string,unknown>|null}` and returns a display string. Guard exact event shape and method; preserve existing `targetRef ?? objectType` semantics for others.

- [ ] Step 1: Create pure behavior tests with hand-derived expected labels for all five review-focus categories, including malicious strings containing URLs and query tokens; assert UI import/use with one narrow source-wiring check.
- [ ] Step 2: Run `node apps/admin/scripts/v4-security-event-target-label.test.mjs` before production change and observe RED because helper/UI wiring is absent.
- [ ] Step 3: Implement minimal pure helper and declaration; change only event target expression. Keep the API audit metadata projection unchanged.
- [ ] Step 4: Rerun new Node test for GREEN, plus existing `apps/admin/scripts/v4-security-audit-two-column-smoke.mjs`, relevant clean security source contracts and `git diff --check` for changed paths; no broad npm test.
- [ ] Step 5: Independent source review assesses privacy, display fallback and test strength. Root stages/commits exact four paths only after fresh verification.

## Gate

GO for isolated source candidate only after RED→GREEN, regressions and independent review. NO-GO for release/primary promotion until Next/React, authenticated API and user-visible UAT, source provenance and existing PostgreSQL gates pass.
