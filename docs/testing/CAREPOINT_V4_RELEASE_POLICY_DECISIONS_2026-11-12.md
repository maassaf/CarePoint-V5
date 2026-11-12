# CarePoint V4 — outstanding release-policy decisions and fail-closed defaults

**Date:** 2026-11-12
**Branch:** `candidate/v4-isolated-runtime-lab-20261112`
**State:** DECISION_REQUIRED; no approval is inferred from this document.

This register separates acceptance of **isolated technical tests** from
approval to deliver clinical/financial workflows. Test-only datasets may be
regenerated; real clinical records, production invoices, audit histories and
live sessions have not been changed.

## DEC-01 — Dependent questionnaire product/clinical scope (SEC-07)

**Current conservative implementation:** the Patient app does not expose
questionnaire status/actions under a dependent patient context; backend checks
the effective patient context before processing questionnaire requests and
rejects dependent actions rather than silently writing them to SELF.
Native Flutter widget tests confirm fail-closed patient identity gating;
no dependent questionnaire clinical UAT has passed.

**Option A (recommended interim):** make questionnaires SELF-only in V4.
Maintain explicit UI restriction in every supported locale and API denial in
dependent context. No automatic fallback to the principal patient.

**Option B:** support questionnaires for dependents *only* after designing:
verified guardian/proxy authority by scope, subject-patient identity bound on
all reads/writes/reviews, explicit reviewer and version attribution, consent,
revocation, historical accessibility, and actor-vs-subject audit trails.

**Decision needed:** Is V4 launch SELF-only (A), or must the full dependent
questionnaire feature (B) ship before sign-off? Pending approval, keep A's
fail-closed behavior but do not mark B complete.

## DEC-02 — Administrative CRUD and clinical retention (ADM-03)

**Observed gap:** provider/doctor administration supports status changes,
profile and archive paths, but literal hard-delete and professional creation
semantics are not fully accepted across reviewed endpoints. Patient clinical
history and audit logs cannot be treated like disposable test fixtures.

**Option A (recommended):** define user-facing Delete as a governed
archive/deactivate operation for real patient/professional identities;
preserve required care, credential, billing and audit history, and record
who performed the action. Allow irreversible purge only for verified
synthetic fixtures in isolated testing, or through a separate legally
reviewed retention workflow.

**Option B:** allow physical deletion of eligible accounts and associated
records under an explicit jurisdiction-specific clinical retention and
identity-governance policy, with immutable audit/provenance controls.

**Decision needed:** approve the Admin CRUD semantics and jurisdictional
retention policy before implementing irreversible deletion. Do not silently
conflate archive with hard-delete.

## DEC-03 — Transportation unit/crew booking overlaps (TRN-01)

**Current coverage:** authoritative assignment rechecks provider credential,
category and compatible active fleet in a serializable transaction.
Reservation of a *specific unit and crew* against conflicting active trips,
crew shifts and capacity is not proven; source tests and simplified Prisma
CAS probes do not close this gap.

**Recommended baseline:** for scheduled transport, prohibit overlapping
assigned time intervals for the **same unit or same crew member**, including
across patient requests; enforce database-backed reservation and atomic
recheck at assignment. Dispatch recommendations cannot bypass the guard.

**Decisions needed:** minimum turnaround buffers by ground/air service,
what counts as an active reservation, whether emergency preemption can
displace a scheduled dispatch, and the manual override authorization/audit
rule. Until chosen, **do not invent buffer minutes or allow silent overlap**.
At minimum fail closed on detected concurrent assignments.

## DEC-04 — PSP authoritative refund reconciliation (FIN-01)

**Current coverage:** policy checks prevent unverified, user-supplied
gateway metadata from finalizing refund status; a synthetic PostgreSQL
unique-ledger race proves a database invariant only. Recovering a PENDING
refund after PSP timeout/crash using a real provider lookup and settling
invoice/ledger exactly once is still missing.

**Recommended policy:** require an authoritative PSP refund-status API and
idempotency reference; reconcile via bounded retry worker; settle financial
records in a single durable transaction **only** after verified provider
confirmation. Unknown PSP status remains PENDING/manual review with
auditable reconciliation attempts, never optimistically SUCCESS.

**Decision needed:** designate the exact payment provider/PSP, supported
refund inquiry API, test credentials and reconciliation timeout/retry
policy. No live PSP requests or refunds are authorized by this document.

## DEC-05 — Facility provenance and cross-facility clinical access (SEC-03)

**Current coverage:** a pure authorization policy and source tests are
staged; facility provenance in clinical order/prescription/RPM storage
and integration across all relevant endpoints remains incomplete.

**Recommended baseline:** default deny cross-facility read/write unless
the principal is authorized in the authoritative facility scope and the
clinical record belongs to that facility. Preserve patient consent and
strict purpose-based audit on intentional cross-facility sharing.

**Decision needed:** authoritative source of facility ownership for
legacy records; whether any explicit shared-care exceptions are in scope.
Do not infer facility membership from matching provider/patient IDs.

## Release obligations unaffected by these decisions

Even if all decisions above are approved, **38 negative acceptance cases**
and **52 live clinical UAT cases** still require exact-SHA execution and
evidence. Browser UAT, telemetry lifecycle on actual devices, real dispatch
concurrency, identity/consent isolation, full WASM-diagnostic CI build and
Forgejo Actions result must not be marked PASS from source or synthetic
laboratory checks. **PRIMARY_READY is not established.**

Changes must continue in isolated branches and synthetic environments;
preserve V3, production services, real tenant data, existing ports, secret
stores and protected Git branches.
