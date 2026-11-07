# CarePoint V4 SEC-02 — Dependent Context Continuity and Patient-Intent Precondition

**Status:** Design proposal for approval; not an implementation or UAT result.
**Date:** 2026-11-08
**Decision already approved:** A+B (atomic valid-context transfer on refresh + server-verified expected-patient precondition).
**Scope:** CarePoint V4 isolated candidate. No V3, `main`, deployment, existing databases, secrets, or blocked CI workflow changes.

## 1. Intent and verified defect

Protect patients against a clinical action, disclosure, or other patient-bound effect silently changing target from a selected dependent (D) to the guardian's own patient (SELF) during session refresh, context expiry/revocation, or an in-flight context switch. The fundamental invariant is:

> A patient-bound operation may affect or disclose information for the patient explicitly expected when that operation began, if the server independently authorizes that same patient; otherwise it must fail before any patient-bound effect. The client-provided patient ID must never select or authorize a patient.

Existing source establishes a concrete risk path, **not a runtime reproduction**:

1. `PatientContextService.switch()` stores D under old `AuthSession.id` (`dependents.service.ts`).
2. `PersistentAuthService.refresh()` atomically revokes S1 and creates S2 but does not transfer the separate `PatientContextSession` (`persistent-auth.service.ts:673–710`).
3. `current(S2)` finds no context and returns SELF (`dependents.service.ts:69–75,126–130`).
4. Flutter `_send()` repeats a 401-affected POST after refresh with identical body (`carepoint_api.dart:1046–1053`).
5. `POST /api/v1/patient/preventive-care/:ruleVersionId/actions` accepts a global rule and action without a patient-bound resource ID, and creates a row for `context.patientId` after per-patient idempotency lookup (`preventive-care.module.ts:304–358`). D's action can therefore become an SELF action if the listed preconditions are satisfied.

Other inspected routes can create a temporary SELF clinical-summary share or an SELF export job under the same lost-context condition. Those exact mobile retries were not demonstrated, and neither route was executed.

## 2. Outcomes, exclusions, constraints

**Goals**

- Preserve a still-valid dependent selection across successful one-shot refresh without extending its original validity period or dependent authority.
- Reject missing, malformed, stale, or mismatched patient intent before patient-bound reads, writes, audit-success events, idempotency lookups, encryption, worker dispatch, downloads, or disclosures.
- Keep client intent stable across 401 refresh/retry, async confirmation, context switch, logout, and the separate clinical-export adapter.
- Preserve existing scope/RBAC rules and refresh-replay denial; protect against concurrent switch/refresh, context cleanup, and revocation races.
- Supply deterministic RED→GREEN coverage and authentic evidence grades, with all unexecuted runtime tests explicitly `NOT_RUN`.

**Non-goals**

- Do not redesign dependent consent/registration, widen clinical permissions, alter financial refund rules, or change patient identity from a header.
- Do not infer safe context from an expired access token or reselect a dependent automatically.
- Do not change login/OTP experience, V3, live services, or the separately denied `.github/workflows/v4-test.yml` upload.
- Do not introduce new `.env` files. Any genuinely necessary new variable must be documented for manual addition.

**Anti-goals**: no silent fallback to SELF for an operation begun under D; no unexpected replay of a clinical mutation after a context-conflict error; no false clinical PASS from source-only checks; no reliance on Node 18 as a supported API runtime.

## 3. Approaches considered and selection

| Approach | Benefits | Costs / insufficiency | Decision |
| --- | --- | --- | --- |
| A only: transfer valid context on refresh | Maintains continuity for ordinary refresh | Does not protect expired/revoked selections, concurrent switches, or old in-flight requests | Rejected as insufficient |
| A+B: atomic valid-context transfer and required, server-verified expected-patient precondition | Maintains normal D workflows and rejects target-shift effects even if continuity fails | Requires coordinated API/mobile migration and strict legacy behavior | **User approved** |
| A+C: transfer plus invalidation requiring explicit reselection without per-request patient expectation | Explicit failure when authority invalid | Cannot prove an already prepared request's original target after valid switch; requires persistent invalidation state | Alternative not selected |

## 4. A — transactional continuity in the API

Extend the existing `PersistentAuthService.refresh()` database transaction, not a post-commit handler. A winning predecessor refresh CAS, successor creation, and any patient-context transfer must commit or roll back together. A losing CAS must not create or transfer context and must retain the existing 401/replay audit behavior.

Within the same transaction, read the predecessor's stored context and verify all conditions against current data:

- Predecessor belongs to the active patient account and is the successfully claimed refresh session.
- Context guardian matches that account; mode is `DEPENDENT`; stored patient and relation agree; original `expiresAt` is in the future.
- The exact dependent relation belongs to the same guardian and dependent, has effective verified/unrevoked authority within its start/end dates, and the dependent still exists.
- Never copy inactive/revoked/expired/corrupt context. A legitimate refresh may still succeed; B then rejects an operation expecting D until explicit reselection.

Transfer or replace the selected-context row so that at commit only S2, not S1, holds the selection. Preserve `patientId`, `relationId`, `mode`, `selectedAt` and the original deadline (possibly shortened by relation expiry); **do not renew the 12-hour selection window**. Continue checking live dependent scope on each operation; copying context does not copy authority.

Do not call `PatientContextService.current()` from inside this transaction: its ordinary Prisma client and reset/delete side effects are not transaction-bound. A shared transaction-aware validation helper may use the existing pure dependent-authority engine; document new module wiring rather than hiding a dependency cycle.

### Race and revocation consistency

- Refresh versus switch: a switch committed before refresh's serialization point is transferred; a switch against an already-revoked predecessor must fail instead of creating an orphan context.
- Revalidate session liveness/ownership during `switch()`, with a consistent transaction/locking scheme shared with refresh. The existing unchecked upsert is insufficient.
- Snapshot-conditional cleanup prevents an older `current()`/`resetToSelf()` read from deleting a newer selection on the same session.
- Relation revoke/expire/change cannot race with refresh to resurrect invalid authority. Use a documented consistent lock order and/or serializable transaction discipline, with bounded conflict retries and tests; do not assume the initial account-status read or an old guard check remains valid at commit.
- Preserve one-shot refresh rejection, access-session revocation semantics and existing RBAC. Avoid silently redefining session-family logout/revokeAll behavior; record it as a separate security decision if needed.

## 5. B — trusted resolution plus patient-intent precondition

Proposed transport contract: `X-CarePoint-Expected-Patient-Id` on **every protected patient-bound operation, including SELF**. This header is a client assertion only, not an ACL, target selector, or authority grant. Use one server-side resolver interface, e.g. `resolveExpectedPatient(principal, requiredScope, expectedPatientId)` returning an immutable verified context. The exact TypeScript signature and controller binding are finalized in the implementation plan after inspecting existing contracts.

Enforcement order:

1. Authenticate and apply existing route permission/RBAC.
2. Validate exactly one nonblank, correctly shaped expected patient header; reject missing, duplicate, malformed, or oversized values.
3. Resolve server-owned context and verify account, selected dependent, effective relationship, and required scope. A legitimate SELF result must be derived from server state, not supplied by the header.
4. Compare server-resolved `patientId` with the captured expectation. Mismatch, expired/lost selection, or stale request fails before patient-bound side effects.
5. Pass the **same verified context** to nested services and asynchronous work. Do not re-resolve a different patient later or use a header to override a failed authorization.

Proposed stable errors: missing/invalid expectation → HTTP **428**, `PATIENT_CONTEXT_PRECONDITION_REQUIRED` (malformed input can use 400 if the existing API contract requires it); resolved mismatch/lost selection → HTTP **409**, `PATIENT_CONTEXT_RESELECT_REQUIRED`; insufficient dependent scope retains HTTP **403**. No automatic context switch, SELF substitution, or replay after 409/428. A denial may emit minimal security audit metadata but no clinical SUCCESS audit or data payload.

**Deliberate legacy policy for approval:** old clients without a precondition must fail closed on protected operations, even when server resolution is SELF. Otherwise a silently lost dependent selection remains undetectable. Deploy coordinated compatible clients and test API only in isolated V4 before enabling stricter enforcement; show an update-required/reselection message. There is no security-safe bypass based solely on a client version header.

### Initial route coverage and audit rule

Inventory from source contains 19 direct `resolveEffectivePatient` call sites expanding to at least 21 patient HTTP routes, plus indirect clinical export/download and non-core mobile transports. The implementation plan must inventory *all* effective-patient consumers and patient-bound side-effect routes before accepting coverage; the following is the tested seed list, not a claim of completeness.

- P0 clinical action/mutation: preventive-care POST; medication reminders create/update/intake; adverse-events create; prescription refill request; referral-share revoke; appointment-preparation PATCH.
- P0 disclosure/side effects under `CLINICAL_READ`: export create, temporary summary-share create/revoke, export worker, download grant and artifact retrieval, appointment-preparation GET (performs default-task upserts).
- P1 patient-bound reads: preventive-care, reminders/intakes, adverse events, refill requests, health summary, referrals, share listing, appointment follow-up and other selected-dependent views. A patient-bound GET must not silently render SELF while the UI says D; stage P1 implementation before the first V4 rollout, not as an optional permanent backlog.
- Export worker must bind any queued job to its stored patient and revalidate current authority **before** summary reads/decryption/audits. Export job/get/grant/download must not rely only on account ownership when the product contract is context-bound.
- Public anonymous `/s/:token`, authentication endpoints, explicit SELF-only APIs, and admin/provider operations require **separate policy**, not a mandatory patient-selection header by default. Existing token-bound share revalidation remains.

### Independent source census and coverage boundary (2026-11-08)

A second read-only audit confirmed the **19 direct resolver call sites / 21 patient HTTP endpoints** enumerated above. The following additional export routes use account-owned stored jobs without that resolver and must be included before accepting any patient-intent coverage:

| Indirect route | Current authority source | Safety decision / required review |
| --- | --- | --- |
| `GET /patient/exports/:jobId` | Export `mine()` checks job ID plus account | Confirm context/authority requirements on listing/read and expired-artifact cleanup |
| `POST /patient/exports/:jobId/download-token` | Same stored job/account; creates disclosure grant | Require an expectation matching the stored job patient (D for a D-scoped job) and current authority before grant |
| `GET /patient/exports/:jobId/download` | Same stored job/account; consumes a single-use grant | Recheck patient, authority and grant before artifact disclosure |

The export worker and nested health-summary generation are additional **non-HTTP** consumers, while public token-bound `GET /s/:token` is a deliberate exception with its own relation/expiry enforcement. Endpoint HTTP method alone does not determine side effects: appointment-preparation GET creates default tasks, export GET may expire artifacts, download GET consumes a grant, and public share GET updates access counters.

Crucially, many other patient-labelled controllers explicitly resolve the **account's own patient** rather than the selected proxy context. Source examples include personal profile, clinical documents/history, observation/vitals, care plans, billing, bookings, medical transport, emergency requests, and food diary. They are *not* already dependent-capable and must not silently become proxy operations. Their UI must not represent SELF-only data as dependent data. Any requirement to enable those features for dependents is separate product design and RBAC work, not an incidental SEC-02 authorization change.

Audit boundary: 303 module TypeScript files and 761 HTTP decorators were screened; a lexical patient/permission filter surfaced 154 candidate decorators in 39 files, **not** 154 context-sensitive routes or a proven exhaustive mounted route count. Class-level permissions and indirect resource paths require explicit review. The 21-route matrix covers the named context-service consumers, not every possible account-owned indirect disclosure.

**Proposed export lifecycle policy — requires user confirmation:** A D-scoped export job remains immutably bound to D and may continue through an ordinary S1→S2 refresh, later selection of E/SELF, or logout **only while the same guardian still has live authority to D**. A background worker revalidates that guardian-to-D authority independently of the now-rotated old session; it uses the already-verified stored job patient as a fixed target, never as a new selection permission. Interactive job listing, grant creation, download and share operations still require a fresh authenticated session, explicit D selection, an expected-D precondition, and live scope. Logout alone blocks new interactive access; revocation/expiry stops any subsequent worker processing or disclosure. Previously issued download grants must not outlive revocation; artifact invalidation and safe cleanup need tests. Authorization/retention for already completed externally delivered shares is a separate token-lifecycle policy.

**Proposed in-flight authorization boundary — requires user confirmation:** Revocation that commits **before** a patient-bound mutation's serialization/authorization point must prevent that effect. Clinical DB mutations should validate authority at the same controlled transaction boundary as the write; queued and externally visible disclosure stages revalidate immediately before releasing data/grants or starting the stage. An operation whose authorization boundary already completed before revocation may finish that bounded stage; it is not retroactively undone. This tradeoff does not promise that a revocation can retract bytes already streamed or an audit already legitimately committed. Deterministic barrier tests must establish the chosen order.

## 6. Flutter: immutable request identity and transport handling

- Capture an operation snapshot containing the patient selected when a patient-scoped screen/draft or confirmation began, plus a local context/lifecycle generation. Obtain patient identity from `patientContext()` response; **never infer SELF** from a failed lookup or an account identifier.
- Thread that immutable expected ID through each sensitive API invocation and unchanged across 401 refresh/retry, idempotency key reuse, and the entire share/export download-grant flow. Do not sample the current UI patient immediately before sending an old draft.
- Apply the common header to `CarePointApi._send` and to `PatientClinicalExportApi._request`; the latter owns a separate HTTP client and separately retries after `restoreSession()`. Audit `Release1SchedulingApi.book`, `_HomeExerciseApi.completeTask`, and other patient-scoped transports; either carry expectation or receive a deliberate documented SELF-only exemption.
- The second mobile census found **16 transport-bearing files** under `packages/mobile_core/lib` (15 direct `package:http` imports plus one part-library SSE transport). Beyond the principal clients, account for patient follow-up list/detail, nutrition care-plan reads, and `CarePointTransportApi.transportRealtimeEvents` SSE. Their current headers omit an expected-patient precondition; follow-up/nutrition and SSE do not exhibit the core client's 401 retry. This is a coverage finding, not proof of wrong-patient disclosure. Assess each against the backend's SELF-only versus dependent-capable contract before attaching B.
- Provider/doctor-specific transports (nursing, physiotherapy, nutrition, signatures, offline sync, field routes/media) are separate consumers, often with explicit appointment/job/patient resource IDs. Do not force a patient-selection header onto professional access without an independently justified contract. Verify the four applications' non-patient paths remain unaffected.
- Use single-flight refresh to prevent concurrent single-use refresh-token races. Preserve each caller's own expected patient across its retry, not a shared mutable current target.
- Serialize/safeguard token persistence with a local auth-lifecycle generation so late refresh cannot resurrect credentials after logout or a newer login. Check generation across awaited storage writes, not only before them.
- Serialize/context-version UI selection transitions. On switch, ignore stale responses, invalidate drafts and screens tied to another patient, disable duplicate switch/submission while selection is unresolved, and never convert context-fetch failure into a trustworthy SELF selection.
- On 409/428, stop clinical replay, discard/hold patient-bound pending work and sensitive downloaded material, reload context, show clear reselection/update instructions, and require a **fresh deliberate submission**. Do not retry automatically after a context change.
- Shared `mobile_core` changes affect patient, doctor, provider and transport-provider mobile packages. Keep non-patient auth/requests unchanged and test all four consumers.

## 7. Verification and evidence contracts

Implement RED→GREEN with synthetic guardian `S`, dependent `D`, second dependent `E`, unrelated patient `U`; a published GLOBAL preventive rule; deterministic clock and explicit barriers, not sleeps. Test expected patient mismatch **before** idempotency lookups and writes. For every rejection assert zero clinical rows, zero clinical SUCCESS audits, no reads/decrypt/encrypt/snapshots, no shares/export jobs/grants, and no dispatch; minimal denial audit is permitted.

| Case IDs | Core oracle | Required level |
| --- | --- | --- |
| SEC02-01 to 05 | Ordinary D refresh/retry; invalid/expired relation or selection; corrupt context; atomic rollback | Flutter MockClient + real API/PostgreSQL transaction tests |
| SEC02-06 to 07 | Switch-before-refresh and refresh-before-switch order under explicit barriers | Real PostgreSQL and HTTP concurrency |
| SEC02-08 to 10 | Wrong/missing/malformed expected identity; all initial routes protected before effects | Controller/service and HTTP route matrix |
| SEC02-11 to 13 | Worker binding; idempotent D replay; export job identity under context change | Service/PostgreSQL worker and HTTP |
| SEC02-14 to 15 | Logout, consumed refresh replay, parallel refresh CAS winner | Flutter and real HTTP/PostgreSQL |
| SEC02-16 to 17 | Concurrent mobile 401 and logout during pending refresh | Deterministic mobile MockClient scheduler |
| SEC02-18 | Dependent read versus write scope after transfer; revocation never widens access | Authority engine, service and HTTP |

Additional acceptance: compare pre/post counts and patient IDs, verify all clinical 409/428 failures have no effects, inspect audit/event data without leaking clinical payload, and run cross-app Flutter regression. Do not mark a source-only or mocked test as clinical HTTP `PASS`.

Current observer environment is Node 18.19.1/npm 9.2.0, while the repository requires Node >=22.11 and <25 / npm >=10; dependencies, built API and isolated PostgreSQL are absent. Runtime UAT remains **NOT_RUN** until an independently verified disposable DB, Node 22 toolchain, synthetic fixtures, disabled outbound integrations, and safe teardown are approved. A test-looking database name is not proof of isolation; no reset or data regeneration may target the shared VPS deployment.

## 8. Sequence, acceptance and rollout boundaries

1. Approve this design and its explicit legacy behavior. Write a task-level implementation plan, then TDD on an isolated candidate branch/worktree with `NetCTC <netctc@gmail.com>` commits.
2. First implement authenticated expected-patient verification and HTTP contracts, then atomic server refresh transfer/switch ordering, then Flutter immutable snapshot/retry/UX and remaining route inventory. Each increment gets independent spec/quality review.
3. Execute source-level tests without overstating them; use only authorized isolated infrastructure for Node 22/PostgreSQL/Flutter/HTTP clinical acceptance. Keep the existing 18-case ledger as `NOT_RUN` until actual evidence exists.
4. Coordinate V4 API and all affected clients; a legacy protected request without expected patient receives an explicit fail-closed response. Observe auth 409/428 rates and patient-target mismatch denials in V4 test before any rollout decision.
5. Never touch V3, `main`, production patient data, other deployments, Forgejo/GitHub synchronization or the `.github/workflows/v4-test.yml` file whose upload was explicitly denied. No push, PR, merge, or deployment in this task without separate authorization.

## 9. Builder decisions and explicit follow-ups

The implementer may select one coherent Prisma transaction/lock arrangement, but must document a single serialization order and demonstrate the switch/refresh/revoke races with deterministic tests; a one-line context copy is not sufficient.

The following are **not silently added** to this fix: changing already-approved authority when credential evidence expires; revoking an entire rotated session family on logout; a new server context-revision protocol for same-patient ABA across devices; universal header enforcement on SELF-only, public, admin or provider routes. Each merits a separate security/product decision if discovery shows the invariant cannot otherwise hold.

Three materially consequential policies remain subject to explicit design approval before implementation:

1. **Legacy fail-closed:** missing expected-patient precondition fails closed on protected clinical requests, including old clients and SELF, until clients are upgraded.
2. **Export lifetime:** a job for D survives normal refresh/switch/logout with continuing D authority, but new interactive access requires D selected and reauthorized; revocation cuts off future worker/disclosure stages.
3. **Revocation ordering:** an effect may finish only if its bounded authorization/serialization point precedes revocation; otherwise deny before effects.
