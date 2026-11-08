# Transport Healthcare Center Ownership Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Exclude cross-provider clinic locations from the transport healthcare-center catalog without excluding legitimately referenced centers.

**Architecture:** Propagate eligible service ownership through the existing four-query read path (modalities, contexts, locations, providers) and fail closed when a service-location owner pair does not match. Exercise the actual service method in a dependency-free synthetic mocked Prisma harness.

**Tech Stack:** Nest/Prisma TypeScript production source; Node 18 built-in `node:test`, `assert`, `fs`, `vm` test harness.

**Spec:** `docs/superpowers/specs/2026-11-08-v4-fourteenth-wave-transport-ownership-design.md`

## Global Constraints

- Change only `services/api/src/modules/transport/transport-saved-locations.module.ts` plus one new focused test `services/api/scripts/v4-transport-healthcare-ownership.test.mjs`.
- The source method signature `async healthcareCenters(rawQuery?: string)` and result `{ items }` remain unchanged.
- No migration, new dependency, `.env`, live HTTP, Docker, sudo, push, merge, or deploy.
- Do not read `.ci`, `.github/workflows/v4-test.yml`, or `apps/admin/scripts/v4-admin-global-auth-proxy-smoke.mjs`; preserve the three existing dirty paths exactly.
- Use only the installed VPS SSH Gateway plugin for VPS operations, in the isolated candidate worktree.
- Node18 mocked-service tests and existing clean source checks only; real Nest/Prisma/Postgres/UAT NOT_RUN.

## Review Focus

- Invalid provider A service → provider B location: B excluded unless B has its own eligible context.
- Valid provider A service → A location: A retained.
- Mixed A→B invalid and B→B valid: B retained exactly once.
- Missing eligible service ownership or empty contexts: no spurious results.
- Existing query filtering and response limits: unchanged.

---

### Task 1: Enforce clinic ownership in transport discovery

**Files:**
- Modify: `services/api/src/modules/transport/transport-saved-locations.module.ts`
- Create: `services/api/scripts/v4-transport-healthcare-ownership.test.mjs`

**Interfaces:**
- Consumes `serviceModality.findMany` rows with `serviceId` and `service.providerId`, and `serviceDeliveryContext.findMany` rows with `serviceId`, `clinicLocationId`.
- Produces the existing `{ items: HealthcareCenter[] }` response, never including a location unless at least one eligible context matches its actual provider.

- [ ] **Step 1: Write a RED synthetic regression.** Extract the single `healthcareCenters` method via exact, unique start/end boundaries from the real TypeScript source. Erase only the explicit syntax it uses (the optional argument and in-method type predicates/type parameters) and execute that method in a Node `vm` context with entirely mocked Prisma delegates. Assert valid, cross-owner, mixed-owner, empty, and oversized query cases. Mock service relations and locations with synthetic IDs only; include assertions that the query selects service provider and context service identity after implementation. The initial wrong-owner output must fail before any production edits.
- [ ] **Step 2: Run RED:** `node services/api/scripts/v4-transport-healthcare-ownership.test.mjs`; expect at least the A→B negative test to fail.
- [ ] **Step 3: Minimal source correction.** In `healthcareCenters`, select eligible `service.providerId` and retain context `serviceId`. Build `Map<locationId, Set<providerId>>` from eligible service-context pairs and filter locations on exact actual `(id, providerId)` membership before mapping to presentable items. Keep all other checks, queries and caps stable.
- [ ] **Step 4: Run GREEN:** the new test passes, plus `node services/api/scripts/v2-transport-phase5-smoke.mjs` and `node services/api/scripts/v4-transport-healthcare-search-picker-smoke.mjs`. Run `git diff --check` scoped to the target files. Record Node version and real-runtime limitations.
- [ ] **Step 5: Independent spec/security review before committing.** Stage only the two explicit paths, verify staged names and diff check, and commit with a concise `fix(transport): reject cross-provider healthcare centers` message after the review is clean.
