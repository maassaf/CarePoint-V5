# CarePoint V4 Professional Acceptance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task; use checkbox (`- [ ]`) steps for tracking. Do not start before the owner reviews this plan and selects an execution method. The owner requested a recoverable Git tag before modifying code.

**Goal:** Require an independently audited acceptance by the assigned clinician/provider and valid financial clearance before any V4 clinic, home or telehealth service can start; decline safely and compensate funds without duplicate entries.

**Architecture:** Add an explicit decision state and immutable decision event, expose a provider-scoped idempotent API, and centralize care-start eligibility behind financial and clinical gates. Decline atomically cancels access and schedules idempotent financial compensation. Roll out behind a V4-only flag, preserving existing historical records.

**Tech Stack:** NestJS, Prisma/PostgreSQL, Jest (verify actual repository script), Flutter/Dart, LiveKit, V4 simulated payments and insurance, Forgejo Actions, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-10-23-carepoint-v4-aceptacion-profesional-design.md` (approved 23 October 2026).

## Global Constraints

- **Task 0 is a hard blocker:** verify and publish pre-change annotated tags for all three maintained branches (`main`, `Development`, `Entorno-V4`) before any code edit, migration or deployment. Record exact SHAs, prove each tag resolves to its intended commit and apply Forgejo protected-tag rules where available. A Git tag is not technically immutable unless its remote protections enforce this. Never force or move a tag.
- Do not edit or deploy into V3. Never reuse V3 ports, containers, volumes, databases or routes.
- Do not push to protected `main`. Use feature branch → PR with required Forgejo check `CarePoint V4 Forgejo Lightweight Gates / Security, lockfile and UAT evidence contracts (pull_request)` → promotion after evidence.
- Work in an isolated Git worktree on a confirmed Forgejo source branch; never edit the detached deployed release `/opt/carepoint-v4/releases/953dc805d97d67510a9759d2ad9410497ff08124`.
- Preserve historical synthetic UAT appointments and receipts; no unannounced resets or destructive migrations.
- A `CONFIRMED` appointment and `PAID` invoice alone must never authorize a new service. Require `ACCEPTED` + financial clearance + modality controls.
- Use existing authorization, logging, outbox, billing, insurance, localization and testing patterns where verified. Do not create parallel financial ledgers.
- The API must return the same result for a byte-equivalent idempotent retry, and `409` for a conflicting decision.
- Clinical decisions are made by the assigned active provider with the appropriate permission; ownership is checked by the API.
- New UAT data and payments only in isolated V4 fixtures, each run with a unique idempotency key; zero-copay insurance creates no patient charge.
- No customer-facing or operational success claims without fresh test output, persisted audit/event evidence and SHA traceability.

## Required repository discovery before Task 1

Task 0 records which branch is authoritative, Forgejo remote name and URL, protected-branch rules, actual package manager, test script and existing refund/insurance reversal APIs. Paths below follow the inspected V4 release; compare them against current `Development` before editing. If a path differs, update the plan with the observed exact path in the task ledger before implementing that task. **Do not guess a payment endpoint or silently substitute a shell command.**

**Proposed verification command contract** (run from the isolated repo root; Task 0 must confirm scripts/runner paths and record any exact replacement before Task 1):

| Check | Proposed command |
|---|---|
| API unit | `npm --prefix services/api test -- --runInBand <test-filename>` |
| API integration | `npm --prefix services/api run test:e2e -- --runInBand <test-filename>` |
| API Prisma | `npm --prefix services/api exec -- prisma validate` |
| API lint and type | `npm --prefix services/api run lint` and `npm --prefix services/api run typecheck` |
| Doctor Flutter | `cd apps/doctor-mobile && flutter test && flutter analyze` |
| Provider Flutter | `cd apps/provider-mobile && flutter test && flutter analyze` |
| Patient Flutter | `cd <verified-patient-app> && flutter test && flutter analyze` |

`<test-filename>` and `<verified-patient-app>` are substitution slots resolved to actual files in the repository before running; they are not commands to paste literally. If `npm` is not the package manager or the script is absent, Task 0 substitutes the observed equivalent and records it in the manifest. Never install dependencies as an implicit side effect of a test command.

## File responsibility map

| Target | Responsibility |
|---|---|
| `services/api/prisma/schema.prisma` + additive migration | Nullable legacy-aware state; immutable event; compensating outbox uniqueness |
| `services/api/src/modules/scheduling/professional-decision.service.ts` (new) | Decide, own/role check, atomic transition, event and decline enqueue |
| `services/api/src/modules/scheduling/dto/professional-decision.dto.ts` (new) | Input validation and public decision contract |
| `services/api/src/modules/scheduling/scheduling.module.ts` | Provider-scoped POST endpoint and response serialization |
| `services/api/src/modules/scheduling/care-start-eligibility.service.ts` (new) | Shared, tested `canStartCare` decision and reason codes |
| `services/api/src/modules/telehealth/telehealth.service.ts` | Token and `canJoin` gates |
| `services/api/src/modules/provider-workflow/provider-workflow.service.ts` | Domiciliary arrival and clinical start gates; exclude separate transport acceptance |
| `services/api/src/modules/finance/` or verified existing payments module | Existing gateway adapter and idempotent refund/insurance compensation jobs |
| `apps/doctor-mobile/lib/`, `apps/provider-mobile/lib/`, Patient app's verified Flutter root | Acceptance actions and patient status presentation, i18n/RTL |
| `services/api/test/` and affected Flutter `test/` | RED→GREEN unit, integration and UI scenarios |
| UAT agent's verified source and ledger | Authenticated screenshots and new case reconciliation |

## Review Focus

The following five subtle failures are explicitly tested by the owning tasks:

1. **Patient money captured, then provider rejects while a retry arrives:** cancel care once, refund exactly once and expose an intermediate state (Tasks 3, 8, 9).
2. **Insurance 70/30, partial compensation succeeds and the other fails:** keep patient blocked and show reconciliation anomaly until both components settle (Task 9).
3. **Provider identity changes between listing and deciding:** re-check provider ownership and active capability inside the transaction, reject stale decision (Task 3).
4. **Telehealth clearance changes between `canJoin` display and token issue:** re-evaluate gates server-side at issuance; do not trust cached screen state (Tasks 5, 6).
5. **Old `CONFIRMED` or `ENDED` rows have no decision field:** do not fabricate acceptance or break historical audit; unfinished appointments require a real decision (Tasks 2, 5, 12).

---

### Task 0: Pre-change recovery tags, checkout and environment inventory

**Files:** Record SHA/tag inventory in `docs/uat/professional-acceptance-baseline-2026-10-23.md` on the isolated documentation branch; do not alter product code.

**Interfaces:** Produces a manifest `{branch, commit, tag, peeledCommit, remote}`, a verified independent worktree and actual test command names for all later tasks.

- [ ] **Step 1: Read-only state** — `git remote -v`, `git fetch <FORGEJO_REMOTE> --tags` (without pruning any refs), `git ls-remote <FORGEJO_REMOTE> refs/heads/main refs/heads/Development refs/heads/Entorno-V4`; inspect `git status --short`, current branch protection and active deploy SHA. Expected: exact and unambiguous SHAs, clean checkout or isolated worktree. If a branch spelling differs, record it; do not guess.
- [ ] **Step 2: Detect tag collisions** — query the remote for `carepoint-v4-pre-profacc-20261023-main`, `...-development` and `...-entorno-v4`; if any exists, compare its peeled SHA with intended commit. Expected: tag missing or already matches. Mismatch is an explicit STOP, never force-overwrite.
- [ ] **Step 3: Tag each original commit** — create annotated tags with `git tag -a <tag> <exact-sha> -m 'CarePoint V4 pre professional acceptance recovery <branch> <sha>'`; push only each `refs/tags/<tag>` to Forgejo. Expected: three tags published, no branch updated.
- [ ] **Step 4: Prove recovery** — `git ls-remote <FORGEJO_REMOTE> 'refs/tags/<tag>^{}'` and `git cat-file -t <tag>`; peeled SHA equals branch baseline for each. Enable protected-tag rules for the new recovery-tag naming pattern if Forgejo permits. Create manifest with command output and current V4 deployment SHA, including exact restoration procedure using a new recovery branch (never force reset a protected branch). Expected: 3/3 proofs, protection status documented and no V3 writes.
- [ ] **Step 5: Create feature worktree** — from verified `Development` SHA via `git worktree add -b feature/v4-professional-acceptance <isolated-path> <sha>`; confirm path is not any deployment directory. Include approved spec and plan, then commit documentation. Expected: branch isolated, tests/framework inventory checked and plan preserved in Git.

### Task 1: Baseline characterization and failure tests

**Files:** Create `services/api/test/professional-acceptance-baseline.e2e-spec.ts`; inspect existing `services/api/package.json`, `scheduling.service.ts`, `release1-contextual-booking.service.ts`, telehealth, provider-workflow and finance tests.

**Interfaces:** Produces fixtures and assertions for appointment `REQUESTED→CONFIRMED` after finance, insurer full/copay, `canJoin` and home arrival before any implementation changes.

- [ ] **Step 1: Add characterization tests** for the CURRENT card flow at 15500 SAR, insurance full 15500 SAR without PaymentIntent, insurance partial 11900/5100 SAR, and current `canJoin` and home-arrival contracts. Expected: tests describe observed behavior without asserting the new decision fields yet.
- [ ] **Step 2: Run the exact API test command discovered in Task 0**, scoped to the new suite. Expected: GREEN baseline; failures caused by fixtures or environment are investigated before proceeding.
- [ ] **Step 3: Add stable V4-only synthetic data builders** reusing existing fixture factory and cleaning only generated run IDs; no generalized test DB reset. Expected: repeated run isolation.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-acceptance-baseline`, API lint and typecheck from the verified command contract. Expected: GREEN for all characterization tests. Later tasks introduce and first observe failing acceptance tests before their code changes.
- [ ] **Step 5: Commit** `test: characterize professional acceptance and finance baseline`.

### Task 2: Schema and backward-compatible migration

**Files:** Modify `services/api/prisma/schema.prisma`; create migration `services/api/prisma/migrations/<timestamp>_professional_decision/migration.sql`; create `services/api/test/professional-acceptance-migration.e2e-spec.ts`.

**Interfaces:** Produces `Appointment.professionalDecisionStatus: ProfessionalDecisionStatus | null`, a UNIQUE terminal decision event on `appointmentId` and separate idempotency-key uniqueness, plus outbox job uniqueness. `null` means legacy UNRECORDED, never ACCEPTED.

- [ ] **Step 1: Write failing schema/integration tests** asserting new booking `PENDING`, old appointment `null`, one immutable terminal decision per `appointmentId`, idempotent-key uniqueness and no destructive drop. Expected: RED because fields/tables are absent.
- [ ] **Step 2: Apply additive enum, nullable fields, decision-event model and outbox uniqueness** in Prisma; use explicit `PENDING` in **all** active booking creation routes, including legacy endpoints if reachable. Expected: no backfill that invents acceptance.
- [ ] **Step 3: Create and inspect Prisma migration SQL**, then run migration in a disposable V4 test database. Expected: no DROP/TRUNCATE of existing clinical/financial records, reads of historic rows succeed.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-acceptance-migration` and Prisma validation from the verified command contract. Expected: GREEN new migration suite; legacy rows `null`, fresh rows `PENDING`.
- [ ] **Step 5: Commit** `feat(api): add immutable provider decision schema`.

### Task 3: Atomic professional decision domain service

**Files:** Create `services/api/src/modules/scheduling/professional-decision.service.ts`; create matching `.spec.ts`; modify module injection wiring only where required.

**Interfaces:** Produces `decideAppointment(appointmentId: string, actor: AuthenticatedPrincipal, input: {decision:'ACCEPTED'|'DECLINED'; reason?:string; idempotencyKey:string}): Promise<ProfessionalDecisionResult>` with transaction, unique event, audit and compensation enqueue on decline.

- [ ] **Step 1: Write RED tests** for assigned doctor/lab acceptance, actor mismatch, inactive provider, `CANCELLED`, appointment started/ended, missing decline reason, repeat with same key, contradictory retry and concurrent opposite decisions. Expected: RED; no domain service exists.
- [ ] **Step 2: Implement `decideAppointment`** with scope check *inside* transaction, atomic conditional state update and exact one terminal event; reject invalid transitions. Expected: decision cannot be double applied.
- [ ] **Step 3: On decline, block/cancel appointment and release slot once; atomically enqueue compensation record** if financial exposure exists. Calling an external gateway from DB transaction is prohibited. Expected: one event plus one relevant outbox request.
- [ ] **Step 4: Run** `npm --prefix services/api test -- --runInBand professional-decision.service`, plus baseline e2e command from Task 1. Expected: GREEN; 403/404 ownership policy, 409 conflicts, no duplicated rows.
- [ ] **Step 5: Commit** `feat(api): implement provider-scoped decision state machine`.

### Task 4: Decision REST endpoint and read contracts

**Files:** Create `services/api/src/modules/scheduling/dto/professional-decision.dto.ts`; modify `services/api/src/modules/scheduling/scheduling.module.ts` and provider/patient appointment serializers; create `services/api/test/professional-decision-api.e2e-spec.ts`.

**Interfaces:** `POST /api/v1/provider/appointments/:appointmentId/decision` and read DTO fields `professionalDecisionStatus`, `professionalDecidedAt`, `professionalDecidedBy`, `financialClearance`, optional `compensationStatus`. Task 5 subsequently adds derived `canStartCare` via the shared eligibility service.

- [ ] **Step 1: RED HTTP tests** for valid accept/decline, missing auth (`401`), patient/foreign provider (`403` or anti-enumeration `404`), same idempotency replay (`200`), opposite decision (`409`) and bad DTO (`400/422`). Expected: RED endpoint not found.
- [ ] **Step 2: Implement validated DTO, authenticated provider controller and OpenAPI contract** using existing permission helpers plus ownership from Task 3. Expected: no new blind admin bypass.
- [ ] **Step 3: Extend patient/doctor/provider agenda serializers** with independent finance and decision fields; keep existing `status` field semantics. Reserve `canStartCare` for Task 5, which produces its single-source value. Expected: previously contracted JSON remains compatible.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-decision-api`. Expected: GREEN, authorization negatives and contract snapshots included; no clinical data leakage.
- [ ] **Step 5: Commit** `feat(api): expose audited professional decisions`.

### Task 5: Shared care-start eligibility gate

**Files:** Create `services/api/src/modules/scheduling/care-start-eligibility.service.ts` and `.spec.ts`; integrate module dependency.

**Interfaces:** Produces `evaluate(appointmentId: string, action: 'VIDEO_JOIN'|'HOME_ARRIVAL'|'CLINIC_START'): Promise<{allowed:boolean; reason:string; appointmentId:string}>` and an assertion method that raises the project-standard domain exception when denied.

- [ ] **Step 1: RED decision-matrix tests**: `CONFIRMED` + PAID + `PENDING` denied; `ACCEPTED` + unpaid denied; `DECLINED` always denied; `ACCEPTED` + financial cleared + modality requirements allowed; cancelled/ended denied; legacy `null` unfinished denied, historical ENDED remains queryable. Expected: RED shared gate absent.
- [ ] **Step 2: Implement evaluator** delegating to current financial-clearance service, provider decision state and existing modality/time/consent checks. Expected: one authoritative rule independent of Flutter.
- [ ] **Step 3: Expose stable reason codes** `PROFESSIONAL_ACCEPTANCE_PENDING`, `PROFESSIONAL_DECLINED`, existing finance/time/consent reasons; extend the patient/professional agenda DTO with server-derived `canStartCare`. Behind the V4-only rollout flag, enforce for new and legacy-unfinished bookings; when the flag is off, preserve prior clinical permission until activation. Expected: no false `canJoin` status after activation.
- [ ] **Step 4: Run** `npm --prefix services/api test -- --runInBand care-start-eligibility` and the legacy readback e2e test. Expected: GREEN, no fabricated legacy acceptance.
- [ ] **Step 5: Commit** `feat(api): centralize care-start clearance`.

### Task 6: Telehealth server-side gate

**Files:** Modify `services/api/src/modules/telehealth/telehealth.service.ts`; create/update its `.spec.ts` and `services/api/test/professional-decision-telehealth.e2e-spec.ts`.

**Interfaces:** Consumes Task 5 `evaluate(id,'VIDEO_JOIN')`; outputs `canJoin=false` or denies LiveKit token before accepted+financed+consent+readiness+time.

- [ ] **Step 1: RED tests** for PAID with PENDING, accepted but unpaid, accepted fully authorized, stale frontend clearance, decline or cancel between panel render and token issuance. Expected: old service improperly allows at least one path.
- [ ] **Step 2: Route patient and doctor session panel + token issuance** through fresh server-side gate evaluation; retain consent/readiness/window/E2EE. Expected: no token issuance on stale state.
- [ ] **Step 3: Keep old `ENDED` session evidence read-only** and add new synthetic accepted call ending with audit. Expected: existing historical read paths unaffected.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-decision-telehealth`, telehealth unit suite and verified LiveKit sandbox command. Expected: GREEN, one persisted `TELEHEALTH_SESSION_ENDED` for completed new run.
- [ ] **Step 5: Commit** `feat(telehealth): require provider acceptance before join`.

### Task 7: Home and clinic start gates

**Files:** Modify `services/api/src/modules/provider-workflow/provider-workflow.service.ts`; modify verified clinic check-in/start controller(s); add `services/api/test/professional-decision-care-start.e2e-spec.ts`.

**Interfaces:** Consumes Task 5 `evaluate(id,'HOME_ARRIVAL'|'CLINIC_START')`; outputs denied arrival/start unless professionally accepted and financially cleared.

- [ ] **Step 1: RED tests** for laboratory home arrival with PAID+PENDING and clinic check-in with PAID+DECLINED, plus accepted positive paths and actor mismatch. Expected: at least one old path incorrectly starts.
- [ ] **Step 2: Apply common gate** at server entry of home arrival and every identified clinic start/IN_PROGRESS endpoint; preserve role/capability checks. Expected: no alternate bypass route.
- [ ] **Step 3: Ensure transport-specific acceptance remains independent** and its tests remain GREEN. Expected: zero regression for transport workflow.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-decision-care-start` and existing transport workflow tests. Expected: GREEN.
- [ ] **Step 5: Commit** `feat(workflow): gate clinical starts by professional decision`.

### Task 8: Compensation outbox and refund adapter

**Files:** Extend verified finance/payment module under `services/api/src/modules/` (path recorded in Task 0); create `services/api/test/professional-decline-compensation.e2e-spec.ts`.

**Interfaces:** Consumes Task 3 compensation job. Produces `compensateDecline(jobId:string):Promise<CompensationResult>` with separate card refund and insurer release/reversal legs; statuses PENDING/SUCCEEDED/FAILED/PARTIAL.

- [ ] **Step 1: RED tests** for card 15500, insurance 15500/0, insurance 11900 + copay 5100, and unpaid/zero-charge paths. Expected: no verified compensation adapter yet.
- [ ] **Step 2: Wire current simulator refund/insurance APIs** after inspection and preserve immutable payment/receipt history. If a required API is missing, implement a tested simulator-only reversal contract in the existing finance module first; never claim success from a bookkeeping flag alone.
- [ ] **Step 3: Implement idempotency by original charge/authorization and decline ID** and record each leg separately. Expected: second attempt cannot produce second refund.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-decline-compensation` and compare ledger totals. Expected: GREEN in four finance cases, no synthetic zero-PaymentIntent for full insurance.
- [ ] **Step 5: Commit** `feat(finance): compensate declined care idempotently`.

### Task 9: Failure recovery, worker and operations visibility

**Files:** Extend existing worker/job registration (exact path from Task 0), finance read API/admin view and `services/api/test/professional-decline-recovery.e2e-spec.ts`.

**Interfaces:** Consumes Task 8 `compensateDecline`; provides resumable retries, backoff, partial-failure flags, admin-visible exception queue and audit.

- [ ] **Step 1: RED tests** for gateway timeout before response, repeated worker execution, crash between refund and DB acknowledgement, 70/30 insurance success with copay failure, and admin cancellation of a refund-reason dialog. Expected: incomplete or unsafe recovery path fails.
- [ ] **Step 2: Implement recoverable outbox processing** with lease/retry, unique gateway idempotency keys, no external call within long DB transaction, and reliable partial statuses.
- [ ] **Step 3: Expose operational audit** with reason code, amount per financial leg, retry count and unresolved alerts; never treat pending as settled. The refund dialog cancel must have zero side effects.
- [ ] **Step 4: Run** `npm --prefix services/api run test:e2e -- --runInBand professional-decline-recovery` and ledger reconciliation. Expected: GREEN; exact one financial reversal per original charge/authorization, no care re-enable.
- [ ] **Step 5: Commit** `feat(finance): recover declined-care compensation safely`.

### Task 10: Doctor and other-provider Flutter UX

**Files:** Modify verified appointment feature under `apps/doctor-mobile/lib/` and `apps/provider-mobile/lib/`; create reusable decision panel in each existing UI architecture and corresponding `test/` widget tests.

**Interfaces:** Consumes Task 4 API. Produces two explicit actions Accept/Decline, a required-reason modal for decline, read-only terminal display and localized state.

- [ ] **Step 1: RED widget tests** for PENDING actions, accepted state, rejected state, failure/401/403/409, duplicate taps and reason-dialog cancel with zero API calls. Expected: RED UI missing.
- [ ] **Step 2: Implement authenticated service client + widgets** following existing Flutter state management; no full-screen navigation rewrites. Expected: provider decision persists and re-fetches its own agenda.
- [ ] **Step 3: Complete EN/ES/FR/AR translations and Arabic RTL tests** across narrow and wide viewport; distinguish appointment confirmation from professional acceptance.
- [ ] **Step 4: Run** `cd apps/doctor-mobile && flutter test && flutter analyze` and `cd apps/provider-mobile && flutter test && flutter analyze`. Expected: GREEN without unrelated build regressions.
- [ ] **Step 5: Commit** `feat(flutter): add professional accept and decline actions`.

### Task 11: Patient status and start affordances

**Files:** Modify verified Patient Flutter app appointment/telehealth and payment flow; create matching `test/` widget tests.

**Interfaces:** Consumes Task 4 read DTO and Task 5 reason codes; produces independent finance and professional statuses, disabled start control until both allowed, refund/reversal progress display.

- [ ] **Step 1: RED widget tests** for PAID+PENDING (no start), PAID+ACCEPTED (modalities permit start), DECLINED+REFUND_PENDING, full insurance zero copay, retry/offline state. Expected: RED legacy UI may display inappropriate ready state.
- [ ] **Step 2: Implement separate status chips and server-derived `canStartCare`**; frontend never grants clinical permission on its own. Expected: no misleading confirmed banner.
- [ ] **Step 3: Complete ES/EN/FR/AR/RTL copy and accessibility checks**, including narrow screens.
- [ ] **Step 4: Run** `cd <verified-patient-app> && flutter test && flutter analyze` with the root path recorded in Task 0, then golden tests if present. Expected: GREEN and no unlabeled buttons.
- [ ] **Step 5: Commit** `feat(patient): distinguish finance from clinician acceptance`.

### Task 12: UAT visual agent and end-to-end reconciliation

**Files:** Extend verified V4-only UAT agent `fixtures.cjs`/visual care cases (actual root discovered in Task 0), ledger contracts and snapshot docs; do not change historical runs.

**Interfaces:** Consumes Tasks 3–11; outputs authenticated evidence links and row-by-row results for MED-T04, MED-C01, OTH-C01, OTH-H01, OTH-I01 with unique run IDs.

- [ ] **Step 1: RED agent test** that currently blocks HOME_VISIT or lacks OTH-I01 visual path. Expected: missing visual path caught by explicit test, not misreported PASS.
- [ ] **Step 2: Extend scenario runner** to visit Find Care, finance, professional portal, decision, clinic/home/video start gates and ledger in isolated synthetic runs.
- [ ] **Step 3: Execute full matrix** for cash/card, insurance 100%, insurance 70/30, online/clinic/home and professional rejection before and after payment; negative cases verify no start and correct compensation.
- [ ] **Step 4: Reconcile appointment, provider, invoice, intents, receipts, insurer, compensation, audit and screenshots.** Expected: no contradiction, all claimed PASS rows have real HTTP/visual proof; remaining issues explicitly BLOCKED.
- [ ] **Step 5: Commit** `test(uat): cover professional decisions across care modalities`.

### Task 13: CI, controlled V4 activation and regression/rollback proof

**Files:** Update V4 feature-flag config and Forgejo CI only as required; add `docs/uat/professional-acceptance-release-2026-10-23.md` and deployment evidence manifest.

**Interfaces:** Consumes green Tasks 1–12; produces feature PR, V4-only release SHA, migration/rollback runbook and signed UAT evidence contract.

- [ ] **Step 1: Verify green gates** API lint/typecheck/unit/e2e/migration, Flutter builds/tests for affected apps, UAT evidence contract and security/lockfile required Forgejo check. Expected: every named job green, protected `main` unchanged.
- [ ] **Step 2: Back up PostgreSQL V4** using a scoped encrypted or access-restricted custom-format archive; verify `pg_restore --list`, free disk and restoration procedure. Expected: backup usable before any migration, no V3 database access.
- [ ] **Step 3: Merge through reviewed PR into intended V4 test deployment branch**, record protected branch policy, pre-change tags, container image digests, release SHA; run additive Prisma migration **only** against V4.
- [ ] **Step 4: Roll out API-compatible and UI-compatible builds before enabling `PROFESSIONAL_ACCEPTANCE_REQUIRED`**, activate V4 only for new appointments, then run health/ready, financial, telehealth, clinic and home UAT negative/positive tests. Expected: no V3 change, all intended V4 cases pass.
- [ ] **Step 5: Prove rollback drill without destructive data rollback**: disable V4 flag, restore prior V4 image via recorded digest in a rehearsal, confirm compensations remain resumable, then restore validated candidate only if gates still pass. Record checks and release evidence; never reset branch or drop migration data.
- [ ] **Step 6: Commit** `docs(uat): record V4 clinician acceptance release evidence` and finish with independent full-branch code review before proposing promotion to `main`.

## Dependency order and release gates

`Task 0 → 1 → 2 → 3 → 4 → 5 → (6, 7) → 8 → 9 → (10, 11) → 12 → 13`.

The grouped pairs are logically independent after their shared interface is stable but, per owner's choice, execute them sequentially for deterministic review. No step can claim finished unless its named test was observed RED then GREEN (except operational preflight/rollout checks), code is committed to the feature branch, and the final suite remains green. A failed V4 backup, required CI gate, tag proof or refund reconciler is a **release blocker**, not a warning.

## Execution handoff

**Current state:** Plan prepared for owner review. No tag, schema change, code patch, deployment or database backup has been made by creating this document. The currently accessible scratch directory is not a CarePoint Git checkout, so the plan/spec must be committed in the isolated Forgejo worktree during Task 0 after exact branch verification.

**Recommended execution method:** Direct sequential implementation with `superpowers:executing-plans`, because most tasks share backend interfaces and the owner prioritizes speed without losing checks. Alternatively, a fresh subagent and reviewer per task can improve independent review at the cost of more elapsed time. **The owner has not yet selected either method for this plan; wait for written-plan approval and selection.** The implementer may propose scope corrections if source inspection reveals a different payment or provider API, but must not silently invent contracts or skip tasks.
