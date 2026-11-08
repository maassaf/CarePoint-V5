# CarePoint V4 — Tenth-wave review continuity and dependent-submission design

Date: 2026-11-08. Baseline: `3ac07721ecf9bd515d17557bd6237c31c08d46e3`, isolated candidate `candidate/v4-ci-admin-otp-catalog-20261107`.

## Priorities and constraints

Continue source-grounded fixes without pushing, merging, deploying, touching V3/live services, regenerating data, editing .env, installing dependencies, or reading preexisting user-owned dirty paths. The available VPS has Node 18, but no authorized Flutter/Dart or Node 22 runtime. Any Dart/UI checks here are source contracts and cannot be labeled rendered widget/UAT success.

## Decision A — Credential review actions in REQUEST_CHANGES

The backend `PersistentOnboardingService.reviewCredential` allows a pending-credential review when its onboarding case is either `PENDING_REVIEW` or `REQUEST_CHANGES`. Rejection of one credential changes the parent case to `REQUEST_CHANGES`. `ProviderGovernanceQueue.tsx` currently shows Verify/Reject actions only under `PENDING_REVIEW`, so after the first rejection remaining pending credentials lose their actions despite backend support.

Chosen approach: widen just the credential-action presentation condition to the two server-accepted case states, retaining `credential.state === "PENDING"`, disabled-while-working and mandatory rejection note behavior. Do **not** widen whole-case approval or request-changes actions; approval stays `PENDING_REVIEW` with backend verification. Alternative of narrowing backend to `PENDING_REVIEW` would break a supported review workflow and increase server mutation scope. This is an Admin UI contract alignment, not permission escalation.

## Decision B — A dependent submission should not discard work or confirmation

`patient_dependents.dart` currently dismisses the edit/add dialog before it sends POST/PATCH. On request failure controllers are disposed and inputs lost. On POST success the response is discarded, with no localized acknowledgement; a subsequent list GET failure can mask successful submission. A patient cannot switch pending links until Admin verification, which is intentional and must remain unchanged.

Chosen approach: move POST/PATCH submission inside the still-open modal; validate inputs before submit; display a busy/disabled state and prevent concurrent Add dialogs; on API failure keep the form/data and show a localized inline error; close only after confirmed success, then show a localized success/pending-review acknowledgement **before** refreshing list data. Use returned creation status to distinguish pending review when present. Add human-readable status names in EN/ES/FR/AR; do not expose raw backend enum values as the main status. Preserve self/dependent switching, authority scopes, evidence, ownership and Admin approval policy. A simple snackbar after early dialog closing would leave data-loss and duplicate-request defects unresolved.

## Deferred safety question — laboratory order writes

Read-only audit found `OTHER_PROVIDER` capability-based laboratory entry/validation can mutate a foreign order and subsequently receive 403 from `getOrder`. There is no modeled facility/tenant identifier in inspected authorization principal/Provider/Order schemas, and global delegated laboratory access intent is unsettled. Options need separate product/security decision: resource authorization before write using existing relationship/consent rules, or explicit delegated lab assignment model with matching read/write authority. Do not modify these routes in this wave. Record it for design review and database-backed UAT.

## Evidence limits

Each implementation requires a focused regression that first fails on unchanged source and then passes on the minimal fix. Independent code review and 11 existing source/model checks should be repeated. No release/deployment claims without Node 22/Flutter, Nest/Prisma and authenticated UAT gates.
