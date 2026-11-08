# Transport Phase 5 Address-only Route Contract Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task after root review and separate implementation authorization. Steps use checkbox (`- [ ]`) syntax for tracking. No delegation is required for this single isolated task.

**Goal:** Add one behavioral source-model regression protecting existing address-only saved-location and optional route-preview behavior without changing production code, **after the missing TypeScript compiler prerequisite is resolved**.

**Architecture:** Transpile the existing transport saved-locations module in memory, evaluate it with allowlisted inert framework stubs, and instantiate its exported service against fresh fakes. Execute actual validation and route methods while injecting deterministic capabilities/provider/audit boundaries and forbidding external fetch.

**Tech Stack:** Node 18, `node:test`, `node:assert/strict`, `node:fs`, `node:module`, `node:vm`, repository-existing TypeScript compiler.

**Spec:** `docs/superpowers/specs/2026-11-09-v4-seventeenth-wave-transport-route-contract-design.md`

## Global Constraints

- Add one test file only: `services/api/scripts/v4-transport-route-behavior-smoke.mjs`.
- Node 18; built-in `node:test`, strict assertions, filesystem, VM, and existing project TypeScript compiler only. No installs or dependency/package-script changes.
- Execute actual current production method bodies, not copied algorithms or regex-only assertions.
- No production code changes unless a separately reviewed failure proves a gap.
- No live routes, external fetch, real DB, Google services, Flutter, Docker, environment/secret reads, protected `.ci` reads, staging, upload, or commit.
- This source-model regression does not establish HTTP authorization, database integration, device behavior, or real geographic/ETA accuracy.
- Current preflight is BLOCKED: the installed Node18 environment cannot resolve `typescript` from `services/api` (`MODULE_NOT_FOUND`). No install, alternative transpilation or implementation is authorized by this plan.

## Review Focus

- Latitude-only and longitude-only endpoint input must reject before provider/persistence calls.
- Out-of-range coordinate pairs must reject even with a usable address.
- Disabled routing and AIR must not invoke the provider fake.
- Empty route responses must return unavailable rather than fabricate ETA.
- Provider exceptions are propagated by this service; do not claim a universal structured fallback or tested booking flow.

---

### Task 1: Add and verify the isolated behavioral contract

**Files:**
- Create/Test: `services/api/scripts/v4-transport-route-behavior-smoke.mjs`.
- Read only: `services/api/src/modules/transport/transport-saved-locations.module.ts`, the existing Phase 5/6 smoke scripts, and `services/api/package.json` for compiler resolution context.

**Interfaces:**
- Consumes: exported production `TransportSavedLocationsService(prisma, audit)` and its actual `createSaved(principal, input)`, `routePreview(principal, input)`, `routePreviewForRequest(principal, requestId)` bodies.
- Produces: `loadService(sourceOverride?)` test helper returning the transpiled class with no application bootstrap; `makeFixture()` returns a fresh service plus captured fake provider/persistence/audit calls. Source overrides are memory-only mutation probes, never production writes.
- Fake boundaries: `capabilities()`, `googleRouteJson(body)`, `auditRoute(principal, provider, resolved, reason)`; optionally fixed `patientForAccount(accountId)` only. Keep all validators, waypoint construction and ETA conversion real.

- [ ] Confirm Node major version is 18 and `createRequire` rooted at API package resolves the already available TypeScript compiler. Stop for review if absent. Check allowed source imports and compile diagnostics before evaluation; no installs or broader discovery.
- [ ] Write table-driven tests for every matrix row in the spec. Assert returned fields and zero/nonzero call counts, exact address waypoint payloads, creation patient scope and audit, and no unexpected fake DB calls. Use success fixture `{ routes: [{ distanceMeters: 1200, duration: '121s', polyline: { encodedPolyline: 'fixture' } }] }`; expect ETA 3.
- [ ] Build only the minimal in-memory loader/fixture helpers: transpile actual source to CommonJS ES2022, provide `exports` and `module.exports` as the same object, allowlisted require stubs and throwing fetch. Framework decorators must be no-ops for class/method/parameter usage; exception classes must retain identity and message. Expose neither real application imports nor process environment. Unknown imports fail clearly.
- [ ] Normalize VM-created result object prototypes when comparing to host fixture objects; do not weaken assertions on the actual returned data. A stubbed audit call verifies arguments/invocation only, not real persisted audit records.
- [ ] Run `node --test services/api/scripts/v4-transport-route-behavior-smoke.mjs`. Expected: all behavioral cases pass. Existing correct production behavior may be green initially; do not introduce a production defect to manufacture a red phase.
- [ ] Demonstrate red/green sensitivity using a separate memory-only load: replace exactly one known `return { address: location.address };` occurrence with an incorrect fixture address and assert the address-waypoint check fails; likewise probe one unavailable reason if useful. Require exact replacement count and never write modified source. The unmodified-source suite must remain green. Do not count a regex assertion as the behavioral proof.
- [ ] Run `node services/api/scripts/v2-transport-phase5-smoke.mjs` and `node services/api/scripts/v2-transport-phase6-smoke.mjs`. Expected: each prints its contract acceptance passed message, exit 0.
- [ ] Review the test-only diff and tracked/untracked status; preserve the three known pre-existing dirty paths without reading their contents. Report commands/results and explicitly exclude real DB, HTTP/app, Google/geo/ETA and Flutter validation. Stop before upload, staging or commit.

## Self-review and execution gate

The single task covers all matrix rows, including provider exception semantics and actual request-derived endpoint reuse. No implementation or test execution occurred while drafting these documents. Root must review the candidate design and plan before authorizing implementation; any newly observed production failure requires a separate minimal fix proposal, not automatic scope expansion.
