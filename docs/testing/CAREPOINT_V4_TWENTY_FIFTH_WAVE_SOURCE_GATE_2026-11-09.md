# CarePoint V4 — Twenty-fifth wave source gate

Date: 2026-11-09. **Candidate-only source gate: PASS for selected checks. Runtime / authenticated UAT: NOT_RUN. Release readiness: NOT_ESTABLISHED.**

## Scope and candidate identity

- Isolated linked worktree: `/home/mcpobserver/workspaces/CarePoint-V4-integrated-candidate-20261107`, branch `candidate/v4-ci-admin-otp-catalog-20261107`.
- Starting HEAD: `c1b8a34` (R24 source report). R25 Admin fix commit: **`0a04f7a`** (`fix(admin): reconcile terminal governance queue actions after refresh failure`).
- Work was coordinated across independent read-only Admin, Patient, Provider, prescription-composer and OTP audits, a test-first Admin implementer, and an independent preflight/task reviewer. The task review found **spec compliance PASS**, **quality PASS**, no Critical/Important issues; one Minor test-harness limitation was recorded.
- No deployment, push, merge, database migration, package installation, OTP delivery, external API call, service restart, environment/credential read, or V3 change was performed for this wave. VPS work used only the configured **VPS SSH Gateway**.
- The three pre-existing user-modified paths remain outside the R25 staging and commit: `.ci/v4-adm02-unit-status-contract.test.mjs`, `.ci/v4-negative-regression-matrix-contract.test.mjs`, `docs/testing/CAREPOINT_V4_RELEASE_GATE_LEDGER_2026-11-07.md`. Their contents were not read as part of this work.

## R25 result by area

| Workstream | Evidence-based finding | Status / next gate |
| --- | --- | --- |
| Admin credential-review queue | Found a conditional stale UI snapshot: terminal `approve`/`reject` POST success followed by failing GET could leave the processed row actionable. R25 fixes this specific path by removing only that ID from the local queue **after HTTP success**, before the normal reload. Failed/unauthorized POST and nonterminal credential/request-changes actions do not dismiss locally. Existing authoritative GET filtering is preserved. | **IMPLEMENTED / candidate commit `0a04f7a` / selected source tests PASS.** Authenticated action, backend archive/document readback and UAT **NOT_RUN**. |
| Admin queue archive | Source traces identify archival work in provider approve/reject transactions and review states in the profile; individual credential verification/rejection alone is not a terminal archive. | **SOURCE_INSPECTED only**. No persistence or document readback evidence; do not mark archive UAT PASS. |
| Patient Home / Find Care / Finance / Schedule | Five-tab Home-first layout, Finance under Account, visit and medication reminders, vitals chart/add action and communication-button removal from Find Care are present in inspected Flutter source. Schedule remains wired at index 2; no historical baseline diff was performed. | **SOURCE_INSPECTED**, two selected source-script suites PASS (8 tests). Flutter analyze/widget/device and navigation UAT **NOT_RUN**. |
| Provider direct login / logout | Flutter Provider already mounts shared login directly, with registration secondary option, logout state clearing and next-authenticated-request invalidation handling. | **SOURCE_INSPECTED**. Requested Admin/Provider visual design parity remains a bounded gap; no Flutter/runtime logout UAT. |
| Historical prescription composer | No current tracked occurrence of `resolvedPatientId` or standalone Provider Web composer was located in inspected paths; shared Flutter composer uses a defined appointment ID. | **NOT_REPRODUCED / NOT_FIXED**. Need exact failing route, deployed SHA, sanitized stack and synthetic reproduction before patching. |
| Registration OTP display | Shared Flutter registration UI renders test code only for `deliveryMode == 'display'` and non-null `testOtp`; API permits display only in explicit development/test runtimes and fails closed in production/unknown. Four apps consume the shared flow. Admin/Clinical login is authenticator MFA, not registration OTP. | **SOURCE_POLICY PASS 6/6**. Four-app Flutter widget/live registration UAT and email sending **NOT_RUN**. Email registration adapter not established by this evidence. |

## Test-first queue fix and direct verification

1. New executed callback regression on pre-change source: **RED**, 7/8 passed, one failed exactly because successful terminal `approve` did not schedule local row dismissal.
2. Minimal production change: `apps/admin/components/ProviderGovernanceQueue.tsx` adds a functional state update only after successful `approve`/`reject`. Existing action URL, POST payload, note policy, server refresh and 401 path remain.
3. Updated `apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs` executes extracted current `act` callback using synthetic cases: terminal 2xx plus caught-refresh failure, nonterminal actions, failed POST (403/409/500/network) and 401 redirect. It remains a source/model harness, not mounted React. Independent task reviewer found no Critical/Important defects; Minor observation: the test does not dynamically assert state-update-before-reload ordering, and successful GET composition is covered indirectly by source/predicate checks.
4. Selected Admin regression set after change: **17/17 PASS**, with no new failing tests. Root independently reran all selected R25 scripts together below and obtained **31/31 PASS**. Scoped diff whitespace check passed before the candidate commit.

The exact combined verified command, run from the candidate root on Node `v18.19.1`, was:

```sh
node --test \
  apps/admin/scripts/v4-provider-governance-actionable-queue-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-request-changes-review-smoke.mjs \
  apps/admin/scripts/v4-provider-governance-pagination-smoke.mjs \
  apps/admin/scripts/v2-b6-governance-smoke.mjs \
  services/api/scripts/otp-registration-delivery-contract-smoke.mjs \
  apps/patient-mobile/scripts/v4-find-care-quick-actions-contract.test.mjs \
  apps/patient-mobile/scripts/v4-home-finite-measurement-contract.test.mjs
```

Observed `tests 31`, `pass 31`, `fail 0`, process exit `0`. These are **seven distinct source-only scripts**, not seven application suites or seven live user journeys.

## Residual risks and explicit blockers

- **Out-of-order GET race remains open:** concurrent manual Refresh and action-triggered `load()` have no request sequencing. An older successful GET can resurrect a stale row after local dismissal. The R25 fix specifically addresses successful terminal POST followed by failed immediate GET, not all races. Remediate with a separate request-generation/sequence design and mock concurrency acceptance if prioritized; this was explicitly recorded by independent preflight review.
- Source checks on Node 18 cannot establish a supported Next/Nest build because package engines require Node `>=22.11.0 <25`. Flutter/Dart and required application dependencies were not available in the isolated candidate. No package installation or build was attempted.
- Real Admin governance transaction, credential document retention/integrity, error visibility, rejected/approved case disappearance, and archived-provider profile readback require authorized synthetic-data UAT. A successful source callback test does not prove database commits.
- Provider login **visual parity** with Admin and Patient medication-card loading/unavailable distinction are genuine UI follow-ups, not R25 implemented fixes. Patient Account English label currently reads “Account & privacy”; the user's requested wording merits review without changing functioning Finance entry.
- Registration OTP email transport is not established by the display/SMS source contract; real email delivery was not tested. Never expose or store generated login authenticator codes as a UI shortcut.
- The historical prescription ReferenceError is not reproducible from the current inspected source; do not create a speculative patch.

## Next execution sequence

1. Preserve the candidate-only R25 fix and unrelated dirty user files. Obtain a compatible Node 22 toolchain and Flutter harness in an isolated, resource-bounded environment before build/widget assertions.
2. Run Admin queue synthetic HTTP/runtime and browser UAT: terminal action, GET failure/retry, overlapping refresh race, document archive/profile history and role denial; record sanitized evidence, not just status labels.
3. Run four-app Flutter OTP **widget** negative tests and subsequently disposable dev/test registration UAT. Verify SMS-mode code absence and strict production non-disclosure; separately design/approve email registration OTP delivery if required.
4. Validate Patient Home/Find Care/Finance/Schedule with Flutter widget/visual UAT; validate Provider logout, session expiry and design parity without touching V3.
5. Triage historical prescription bug only once its exact owner build and sanitized reproduction are available. Keep UAT ledger as **NOT_RUN/BLOCKED** until actual observation; **no PRIMARY_READY or release promotion** from this source report.
