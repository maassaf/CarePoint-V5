# Transport Phase 5 Address-only Route Contract — Candidate Design

Status: **PARKED** documentation-only proposal; implementation is blocked by a missing local TypeScript compiler and is not authorized by this document.

## Intent and evidence

Protect existing address-only saved locations and optional route-preview fallback with one isolated Node 18 behavioral source-model regression. Baseline inspected: `59ec755` in the isolated candidate. Existing Phase 5/6 smokes passed, but assert source patterns rather than executing the service. No core production gap was established.

Production source under test: `services/api/src/modules/transport/transport-saved-locations.module.ts`. Relevant existing methods are `createSaved`, `routePreview`, `routePreviewForRequest`, `locationInput`, `optionalLocationPair`, and `routeWaypoint`. Address-only validation is at lines 443–484; route fallback and response conversion at 303–370; request-derived endpoints at 269–300.

## Scope and constraints

- Add one test file only: `services/api/scripts/v4-transport-route-behavior-smoke.mjs`.
- Node 18; built-in `node:test`, strict assertions, filesystem, VM, and existing project TypeScript compiler only. No installs or dependency/package-script changes.
- Execute actual current production method bodies, not copied algorithms or regex-only assertions.
- No production code changes unless a separately reviewed failure proves a gap.
- Preflight on Node `v18.19.1` in the isolated candidate: `require.resolve('typescript', {paths:['./services/api']})` returned `MODULE_NOT_FOUND`. No dependencies were installed; do not start implementation until an independently authorized toolchain is available.
- No live routes, external fetch, real DB, Google services, Flutter, Docker, environment/secret reads, protected `.ci` reads, staging, upload, or commit.
- This source-model regression does not establish HTTP authorization, database integration, device behavior, or real geographic/ETA accuracy.

## Approach

Preferred: read the exact production module, transpile it in memory using the repository's already available `typescript.transpileModule` (`CommonJS`, `ES2022`, legacy decorators, no emitted files), and evaluate it in a fresh `node:vm` context. Load TypeScript with `createRequire` rooted at `services/api/package.json`; preflight its availability and stop if missing rather than install it. Supply an explicit allowlisted `require` for the module's current imports: inert Nest decorators, local exception classes, and identity/security/audit/Prisma placeholders. Unknown imports fail closed. Do not import or instantiate the real Nest/Prisma runtime.

Read `module.exports.TransportSavedLocationsService`, instantiate it with fake Prisma and audit objects, then call its actual methods. Keep real validation, presentation, request lookup, waypoint construction, duration parsing, ETA rounding, and result construction. Inject only service-boundary methods: `capabilities` returns deterministic fixture capability objects, `googleRouteJson` captures request data and returns a fixture, `auditRoute` records calls. For `createSaved`, use real patient lookup/presentation where supported by the fake Prisma surface; alternatively override only `patientForAccount` with a fixed patient fixture, asserting that create receives that patient's ID. Do not stub `locationInput`, `routeWaypoint`, or the method under assertion.

VM `fetch` is an unconditional throwing sentinel and no `process` or ambient environment is exposed. `googleRouteJson` never executes its real network body. Each case receives fresh service/fakes; no global mutation or test cross-contamination.

Alternatives: hand-extracting and erasing TypeScript method signatures avoids a compiler dependency but is brittle and risks testing altered bodies; booting Nest is broader and risks unwanted integrations. Neither is proposed. If the existing compiler is unavailable, return to review rather than silently substitute extraction.

## Required behavior matrix

| Case | Observable assertion |
|---|---|
| Address-only saved location | `createSaved` with label/kind/address and omitted coordinates persists trimmed address, null latitude/longitude, correct patient ID, and emits creation audit; returned `result.location` retains address and null coordinates |
| Invalid endpoint pair | Latitude without longitude, longitude without latitude, and out-of-range complete pair reject before fake writes/routing; patient lookup reads may precede validation |
| Ground, routing disabled | Valid address-only endpoints return `available: false`, `reason: NOT_CONFIGURED`; no route-provider call; fallback audit recorded |
| Air | Valid endpoints return `available: false`, `reason: AIR_NOT_SUPPORTED`; no route-provider call |
| No route | Enabled fake provider returns `{ routes: [] }`; result is `NO_ROUTE`, unavailable, with fallback audit |
| Provider success | Fake returns distance 1200 and duration `121s`; captured origin/destination are address waypoints; result has distance 1200, duration 121, ETA 3, optional fixture polyline, and success audit |
| Existing request, address-only | Fake `medicalTransportRequest.findUnique` returns null coordinates and addresses; actual `routePreviewForRequest` delegates into actual `routePreview`, succeeds using address waypoints |
| Provider unavailable | Fake `googleRouteJson` rejects with test ServiceUnavailableException; actual routePreview rejects without persistence; do not falsely assert that all provider failures become an unavailable response |

Fallback tests prove the preview path does not require coordinates or write booking data. They do not execute booking or prove its availability; that remains a separately scoped integration claim.

## Acceptance and handoff

One Node 18 command runs the new behavioral suite with no network/DB dependencies. Both existing Phase 5/6 source smokes still pass. A deliberate in-memory mutation of the loaded source's address fallback or unavailable reason causes a specific behavior assertion to fail, proving sensitivity beyond source matching; never mutate the production file. Review the test-only diff and status before any separately authorized integration. The previously noticed form place-ID/source round-trip concern is outside this candidate.

This acceptance is **future conditional**, not current evidence: the TypeScript transpiler preflight failed. When resumed, normalize cross-realm VM data before host `deepStrictEqual`, and distinguish mocked `auditRoute` invocation from actual audit persistence.
