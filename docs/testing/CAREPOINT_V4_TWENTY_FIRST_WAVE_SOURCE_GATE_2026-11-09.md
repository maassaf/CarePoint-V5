# CarePoint V4 — Twenty-first-wave source-gate report

**Date:** 2026-11-09

**Candidate:** `candidate/v4-ci-admin-otp-catalog-20261107` in `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`

**Decision:** **GO to retain the isolated source candidate; NO-GO for production, clinical or authenticated UAT closure.** This report is based on scoped source inspection and Node 18 source/model tests, not a React/Flutter build or deployed-system result.

## Delivery and provenance

Commit `e1ca205` (`test(admin): harden actionable credential queue boundary`) contains exactly:

1. `apps/admin/components/ProviderGovernanceQueue.tsx`: a single early guard excludes every state other than `PENDING_REVIEW` or `REQUEST_CHANGES` from the Admin review queue's fetched rows, after the existing kind check and before the preserved family rules.
2. `apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs`: 95 new lines of Node source/model tests. The smoke extracts and executes the actual frontend `load()` filtering callback with synthetic records, checks its linkage to `setRows(next)`, and pins the post-action `await load()` refresh.

The backend, stored records, audits, documents, actions, localization, API contracts and deployment configuration were not altered. This is a **consumer-boundary defense-in-depth safeguard**, not a demonstrated fix to the historical complaint that processed cases remained visible.

## Critical cross-layer finding

A separate agent traced `GET /api/admin/governance/onboarding` through the Admin BFF's `/onboarding` forwarding, the Nest onboarding controller, and `PersistentOnboardingService.list()`. The current backend already restricts the Prisma query to `PENDING_REVIEW` and `REQUEST_CHANGES`. Consequently, the old frontend's lack of a second state check is a conditional weakness only if an unexpected or alternate API response supplies closed cases. The historic live symptom's **actual cause is unresolved**. Do not close the original defect without an authenticated approval/rejection and refresh trace showing the real response and rendered queue.

## Test-first and independent review record

| Gate | Observed result | Limitation |
| --- | --- | --- |
| Before production edit: new queue source/model smoke | **RED: 2/5 pass, 3/5 fail** | Intended failures were DRAFT/APPROVED/REJECTED/unknown/missing inclusion and terminal reload behavior, not parsing errors. |
| After one-line guard: unchanged new smoke | **GREEN: 5/5 PASS** | Executes extracted TypeScript callback with synthetic data in Node, not mounted React. |
| Existing governance request-changes regression | **5/5 PASS** | Existing source/model assertions only. |
| Combined Admin IAM, audit export, OTP, shared MFA and both governance smokes | **48/48 PASS**, independently rerun by controller | Node 18 source/model suite; not TypeScript compilation, browser/API or live UAT. |
| Patient dependent submission contracts | **49 PASS** | Source-contract coverage; widget/network UAT NOT_RUN. |
| PAT-133/134/135 | **PASS** | Source acceptance only. |
| Transport phase 5 and phase 6 | **PASS** | Source acceptance only; real dispatch/telemetry NOT_RUN. |
| New `.mjs` syntax check and exact authored diff check | **PASS** | Scoped checks, not full canonical CI. |
| Independent design review | **APPROVE** | Minor terminology and API-update timing caveats. |
| Independent task code review | **Spec compliant / Task quality Approved** | No Critical or Important findings; source-level evidence only. |

The regression suite was run against the uncommitted reviewed change before root committed the exact two intended paths. The existing three user-owned dirty paths remained **untouched and unstaged**: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, and `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. No `.env` or secret material was accessed or delivered.

## Parallel reconnaissance — facts and residual scope

| Domain | Verified source-level finding | Still open |
| --- | --- | --- |
| Credential document archive | Provider approval calls `archiveOnboardingCredentials(...)` within its transaction, updates/creates provider credentials and verification history, and begins document processing. | Full per-document copy/link path, authorization, listing/downloading/removal from provider profiles, rejection path, and runtime verification. Do **not** claim archival absent or fully complete. |
| Patient Profile questionnaire | A questionnaire destination and clinical-actions entry already exist, but `accountTab()` places emergency contacts immediately after personal-profile entry and `PatientProfilePage` has no direct questionnaire link in its inspected build. | Confirm whether requested placement is in the Profile tab after Personal Information or inside the edit form; test the chosen navigation order; questionnaire answer-version history and Flutter UAT NOT_VERIFIED. |
| Provider prescriptions / tenancy | This candidate tracks `provider-mobile` but no `provider-web`; orders creation checks appointment/prescriber ownership. | Historical Provider Web `resolvedPatientId` error cannot be reproduced here. Cross-facility read authorization needs policy and executable tenancy fixtures; no leak inferred. |
| Shared MFA test maintainability | Prior source smoke has three formatting-sensitive assertions; a bounded test-only refinement is designed. | Safe-to-defer Minor; mutation-sensitive RED/GREEN and Flutter-based MFA validation have not been executed this wave. |
| Server registration OTP structural assertion | Existing baseline source checks persisted from wave 20; proposed stronger analyzer was blocked for reliable parsing. | No new structural exclusivity proof or real delivery/UAT in this wave. |

## Decisions and tradeoffs

1. **Ruling — add only a frontend active-state defense:** a consumer-boundary invariant makes the queue robust to unexpected future API response shapes, without widening shared backend semantics. **Cost if wrong:** redundant filtering and a 95-line source test to maintain; it does not fix a live issue whose cause is unproven.
2. **Ruling — preserve all history and credentials:** do not delete records to remove them from the active queue; defer profile-facing document access and rejected-case archival until traced and tested. **Cost:** the originally requested end-to-end document workflow remains open.
3. **Ruling — do not modify provider facility permissions on partial evidence:** legitimate treatment and patient-consent access must be distinguished from prohibited cross-facility access. **Cost:** tenancy acceptance remains pending.
4. **Ruling — defer Flutter/Profile navigation until placement ownership is explicit:** reuse existing questionnaire destination and avoid duplicate storage. **Cost:** the requested placement remains absent from the inspected Account/Profile action order.

## Release and acceptance limits

**NOT_RUN:** TypeScript/Next build, canonical Node 22 CI, Flutter/Dart analysis and widget/device tests, multilingual/RTL accessibility verification, authenticated clinical/credential workflows, live backend payload capture, full 52-case visual UAT revalidation, and deployment/rollback checks. **No** push, merge, deployment, V3 cutover, database mutation or live service change occurred. Neither `PRIMARY_READY` nor production-ready nor live `52/52 PASS` is claimed.

## Next independent priorities

1. Perform an authenticated credential approve/reject → API response → refresh → queue visual check, recording case IDs/status transitions and evidence. Do this before calling the original queue complaint fixed.
2. Trace provider credential document archive completion and profile access/download/delete authorization, including rejected applications and retention/audit behavior; then design mutation-sensitive tests.
3. Resolve the precise Patient Profile placement for the existing health-questionnaire destination, add test-first navigation, and verify questionnaire response version history separately.
4. Establish the correct provider Web repository/branch and facility isolation policy, then exercise cross-facility RBAC/consent tests before permissions edits.
5. Run Node 22 CI, Flutter builds/widgets, authenticated visual and clinical UAT, and the full release ledger in an approved environment without affecting V3.

**Final status:** the one-line Admin queue guard and its source/model regression are retained in the isolated candidate at `e1ca205`. The backend already filters the normal queue. Reported end-to-end credential persistence, profile-document access, Patient Profile questionnaire placement and production readiness remain explicitly open.
