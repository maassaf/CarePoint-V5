# CarePoint V4 — Task 4 decision endpoint and read contracts

**Date:** 2026-10-23 (Asia/Beirut). **Scope:** isolated feature branch only; no V3/main/V4 active deployment changes.

## Implemented and tested

- Provider-only `POST /api/v1/provider/appointments/:appointmentId/decision`, connected to the already tested serializable transaction service. JWT and `PROVIDER_MANAGE_AVAILABILITY` use existing global Nest guard metadata; assigned, active provider ownership is revalidated inside the transaction.
- Strict closed request DTO: `ACCEPTED`/`DECLINED`, 8–128 character client idempotency key, required bounded reason for decline, rejection of attacker-provided actor/provider identifiers. `@HttpCode(200)` supports exact idempotent retry; opposite or changed decision receives `409` from domain service.
- Responses include the durable event identifiers and separate current `financialClearance` and `compensationStatus`. The financial clearance comes from the existing scheduled-care policy, never from `CONFIRMED` alone. The compensation status is descriptive; a pending or failed job is never reported as refunded.
- Both `GET /bookings/me` and `GET /provider/appointments` enrich only rows returned by their original owner-scoped queries with `professionalDecisionStatus`, `professionalDecidedAt`, `professionalDecidedBy`, `financialClearance`, `compensationStatus`. Existing clinical appointment `status` semantics remain untouched. Legacy `null` professional decision remains `null`; there is no fabricated acceptance.
- Read joins are fixed-size batched Prisma queries (9 model accesses per batch), not one financial query per appointment. Patient/provider read projection omits gateway references, original financial source IDs and the decision event ID.
- A separate versioned OpenAPI 3.1 descriptor is at `docs/uat/professional-acceptance-decision.openapi.yaml`; this is a contract artifact, **not** an assertion that Swagger UI is enabled on the deployed service.

## Fresh evidence

| Verification | Observed result | Limit |
| --- | --- | --- |
| HTTP Nest integration in isolated Node 22 container | **PASS** | Routes, 401/403/400, accept 200, replay 200, contradictory 409; authorization and decision persistence are test doubles, not real JWT or PostgreSQL |
| DTO runtime tests | **5 PASS** | Real Nest `BadRequestException`, no live API |
| Scoped read-service integration with mocked Prisma records | **PASS** | Card 15500 SAR, insurance 11900/5100 SAR, legacy null, batch queries and decision readback |
| Separate pure finance/professional projection checks | **4 PASS** | Pending/partial/failed statuses do not imply refund completion |
| Versioned API/source contracts | **PASS** | Controller wiring, bearer requirement metadata, permission, OpenAPI fields |
| Domain persistence in isolated PostgreSQL 16 | **4 scenarios PASS** | From Task 3, with disposable DB removed afterwards |
| Full-project TypeScript and npm smoke | **BLOCKED — not counted PASS** | The prior full `npm test` runner lacks prebuilt `dist` files; a capped full-project `tsc` run timed out in 100 seconds at 1 CPU (SIGTERM/ETIMEDOUT). Required: suitably sized isolated CI worker and generated Prisma Client before release |

## Outstanding gates (must not be omitted)

1. Run the real JWT+Nest+PostgreSQL HTTP e2e suite and TypeScript/full project regression on an adequately provisioned isolated CI runner. Source-level permission metadata and a stubbed HTTP guard are not proof of the deployed authentication stack.
2. Validate the live API registry/public OpenAPI generation against the versioned descriptor if project documentation tooling supports it; the checked-in descriptor is not automatically registered as a Swagger endpoint.
3. Task 5 will add the **authoritative, server-derived `canStartCare`** field. A positive financial clearance plus provider acceptance alone must not be interpreted as permission to join telehealth, arrive at home, or start a clinic visit.
4. Tasks 6–13 remain pending: every server-side modality gate, financial compensation worker/retry/admin resolution, Flutter EN/ES/FR/AR/RTL UI, visual UAT and controlled V4 release.
5. The full clinical-audit hash-chain integration and end-to-end compensation processor also remain gated as documented under Task 3; no successful external refund has been claimed.

**Isolation:** no active migration, payment, visit, refund, PR merge or deployment was invoked while implementing this Task 4 branch slice. No changes to the three recovery tags, protected `main`, `v4/development`, `entorno-v4`, or V3 are intended.
