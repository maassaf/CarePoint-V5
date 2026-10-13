# CarePoint V4 identity-preserving fixtures — isolated clone proof

This prototype is deliberately restricted to disposable database carepoint_v4_regen_audit_20261012. It must NOT be used on the live V4 database or on V3. It is not a general production reset command.

## Preserved identities
All users, login credentials, MFA, sessions, patient/provider/doctor profiles, provider credentials, catalog items, service definitions and existing synthetic insurance coverage are retained. No username or password is reset. Database trigger carepoint_appointment_pricing_snapshot automatically inserts exactly one pricing snapshot and invoice per appointment; this code intentionally never recreates them manually.

## Operational regeneration, demonstrated on clone
The reset script selectively clears 18 operational root tables; 80 tables are reached by their foreign-key closure, without reaching the protected identity tables. The generator then uses 322 existing patient profiles and 152 active schedulable providers to build 1,932 historical and 644 future appointments, 12,768 slots, 100 transport requests, and 1,562 synthetic encounter-history events referring to actual completed fixture appointments. These events are specifically NOT clinician signatures and do not substitute for signed completion checklist evidence. The future appointments explicitly cover TELEMEDICINE, CLINIC and HOME_VISIT (confirmed: 107/108/107, requested: 107/107/108). Historical completed visits get mock receipts dated before the visit. Cancellations/no-shows result in VOID invoices. The audited clone had 1,713 mock receipts, 1,732 paid invoices and 60 approved eligible insurance cases spanning telemedicine (19), clinic (13), and home (28). Future confirmed telemedicine cases cover paid-with-receipt, insured-approved and unpaid-denied. Insured cases reuse valid active policies and carry eligibility and prior authorization.

Mock insurance and payment records are only fixtures, NOT evidence of a real payment provider executing transactions. All new transport requests remain REQUESTED; there is no assignment without clearance.

## How to verify safely
1. Restore the custom-format V4 test database backup into independent clone carepoint_v4_regen_audit_20261012.
2. Run reset-operational-clone-only.sql with psql -X -v ON_ERROR_STOP=1 against that clone.
3. Run generate-operational-fixtures-clone.sql with the same clone.
4. Check account ID fingerprints, historical receipt timestamps, slot capacity and booking overlap.
5. Export private, representative paid/insured/unpaid samples and pass their JSON Lines path to verify-financial-clearance-engine.mjs under Node 24.
6. Run clone-fixtures-safety.contract.test.mjs to assert clone restrictions and payment safety rules.

The scripts guard on the exact clone database name AND original user/profile counts; PostgreSQL transaction rollback makes failures non-partial. AuditEvent / AuditIntegrityRecord chains are preserved and require separate reconciliation. Additional operational tables not connected by foreign keys require further domain-level review.

Before a future controlled V4 rollout, implement a parameterized but strictly authorized workflow, ensure authenticated end-to-end patient/doctor/provider/insurance/transport UAT, take pre-apply backups and rehearse rollback. Do not infer emergency clinical exception permission from synthetic status. Do not modify V3.

## Synthetic encounter-history semantics
The 1,562 imported ProviderWorkflowEvent rows use event type SYNTHETIC_HISTORY_ENCOUNTER_IMPORTED. Each carries actorId NULL, clinicalSignature false and an exact appointment relationship. This is not clinician-signed completion evidence, not authorization to access medical records and not an executed medical consultation. The 300 existing encrypted ClinicalRecord rows, 14,700 Observation rows and 901 Consent rows are retained as longitudinal records and are not falsely attached to new appointment IDs. Real signed notes, orders and prescriptions must be generated using authenticated clinical application services.

Approved insurance fixture cases cover all three modalities. No real insurer or payment gateway was contacted.

## Future patient-preparation tasks
The generator creates the same default task codes recognized by AppointmentContinuityService for future CONFIRMED appointments: PREPARE_QUESTIONS, REVIEW_DOCUMENTS, UPDATE_MEASUREMENTS, plus required DEVICE_CHECK only for TELEMEDICINE. All are PENDING with no fabricated completion actor, evidence, or clinical approval; REQUESTED appointments have no prep tasks until confirmed.

## Read-only integrity and legacy audit report
Run verify-isolated-clone.sql using psql -X -v ON_ERROR_STOP=1 against the clone after regeneration. It operates in a READ ONLY transaction, refuses any other database name and validates the pending preparation tasks, complete synthetic visit links, finance balances, automatic appointment signals and the pre-existing AuditIntegrityRecord hash sequence, head pointer and AuditEvent relationship.

The earlier synthetic dataset produced 72 audit entries for now-superseded medical transport requests and one for a superseded appointment. These are explicitly classified as PRESERVED_LEGACY_AUDIT_REFERENCE; they are not orphaned new entities or permission to rewrite immutable audit records. Before activating a replacement dataset, verify that operational screens do not dereference historic source identifiers as if those were live entities.

## Authenticated patient-preparation UAT runner

`patient-prep-authenticated-uat.mjs` provides an actual HTTP regression against the separately deployed clone-backed API, not a substitute for complete platform UAT.

The runner **refuses any API URL other than** `http://carepoint-v4-uat-api-20261012:4200/api/v1`; its configuration must include an explicit `CAREPOINT_UAT_TEST_CONFIRM=RUN_ISOLATED_V4_PREP_UAT`, the verified 40-character release SHA, the temporary synthetic-only `CAREPOINT_PILOT_FIXTURE_PASSWORD` and domain `uat.carepoint.test`, plus IDs for three intentionally created pilot appointments. Populate all values in a private external environment file outside Git; do not record tokens, passwords or synthetic patient IDs in CI logs.

The runner validates correct login for two test patients, owner-only read for clinic and home visit prep, cross-patient read/write denial, evidence-required mutation rejection, own clinical order listing, and denial of access to the provider work queue. Its optional successful task update is **disabled by default** and requires `CAREPOINT_UAT_ALLOW_MUTATION=true`. Login itself still creates isolated test sessions and corresponding audit entries. All requests run within the private UAT Docker network; the API, DB and Redis have no published host ports.

Observed with build SHA `7a8bb2464f79132ea3131abe0025599ef41a9405`: **12/12 PASS** for the default authenticated smoke. This proves a subset of patient/role APIs, not doctor MFA, signed orders, telehealth joining or insurance transaction UAT. The closed-pilot safety policy intentionally disables live payment/telehealth/emergency flows.

## Offline adversarial validation for the HTTP UAT gates

The paired files `http-gates-adversarial.mock.mjs` and
`http-gates-adversarial.contract.test.mjs` intercept **all** fetch requests in
child Node processes; they never contact the network or access credentials.
Run `node --test ops/test-v4/fixtures/identity-preserving/http-gates-adversarial.contract.test.mjs`.

Fifteen scenarios verify that the preflight and authenticated UAT gates both
accept a correct isolated happy path **and refuse**: an old API SHA, missing
PostgreSQL/Redis readiness, anonymous clinical information exposure, the
active V4 hostname, cross-patient data disclosure, a missing mandatory device
check, premature readiness, an accepted device waiver, or a waiver that
returns HTTP 400 but still mutates the task. The synthetic offline password
is a hardcoded mock string with no relationship to any UAT or active user.

The separate *live* authenticated device-waiver proof ran against the
private UAT API on source SHA `0f97c912040a8a82536c7335afea8a587db2ac0d`
and verified the HTTP 400 response, `PENDING` follow-up state and absence
of a `NOT_APPLICABLE` mandatory device row. Never claim the offline
adversarial tests alone constitute that live proof.

These tests are not part of any production startup path. Avoid exposing
UAT passwords or tokens in CI, Git history or downloaded documentation.

## CI integration without modifying protected historical workflows

The historical `.github/workflows/ci.yml` is pinned by the immutable
`ops/ci/forgejo-pr-gate-manifest.json` baseline. **Do not change that
manifest** to add fixture checks. The separate
`.github/workflows/carepoint-v4-clone-uat-contracts.yml` runs the 22
offline UAT/fixture/adversarial checks for same-repository pull requests
into `v4/development` bearing the `ci-full` label. This workflow runs
without database services, customer credentials, ports or external provider
requests. The authenticated HTTP UAT itself must remain an intentionally
separate, approval-controlled action against the isolated clone.

## Correct pilot provider credentials and professional MFA UAT

Private pilot doctor fixtures must include \`medical-license\` with a valid,
verified synthetic time window, because the runtime professional credential
gate requires that exact type. Other-provider \`nursing\` fixtures still use
\`professional-license\`. The corrected bootstrap is additive/idempotent by
provider, type and synthetic number; it does not delete legacy credentials
or alter any real onboarding records.

The one-shot \`mfa-professional-isolated-uat.mjs\` is **never run in CI**:
it requires explicit external confirmation, the private UAT URL, exact API
SHA, a fresh synthetic \`pilot.doctor.b\` account with no enrolled MFA, and
a confirmed clinic appointment ID from the isolated working database.
Its TOTP enrollment secret and access token exist only in process memory;
the runner logs outcome codes but never credentials. Once an account is
enrolled the same one-shot test cannot run again; use a new synthetic
actor and a deliberately reviewed harness update, rather than disabling MFA.
It verifies replay denial, MFA-assured session identity, authorized
provider readiness, and two role isolation denials.

The 2026-10-13 isolated working-database run successfully completed 10/10
HTTP assertions after adding verified, clearly synthetic \`medical-license\`
records to two pilot doctors. Neither the reference clone nor active V4/V3
was changed. The independent CI workflow runs only offline contracts,
including checks of this harness and credential types.

## Synthetic signed clinical orders acceptance (UAT)

\`provision-signed-orders-uat-fixture.mjs\` creates a **new synthetic-only**
doctor \`pilot.doctor.clinical@uat.carepoint.test\` with a verified
\`medical-license\` and a \`CONFIRMED\` clinic visit assigned to the existing
synthetic Patient B. It refuses any database name other than
\`carepoint_v4_uat_20261012\`, requires the private-pilot confirmation and
never replaces existing patients or clinicians.

\`signed-clinical-orders-isolated-uat.mjs\` is a **one-shot**, explicitly
confirmed private-network workflow. It enrolls this new test doctor in
MFA, issues one mock-only prescription and one mock-only laboratory order
via the actual authenticated APIs, retries each idempotency key, and verifies
the patient's access and the other patient's denials. All clinical text
contains \`UAT TEST ONLY\` or \`Synthetic\`. It does **not** prescribe
medicines for a real patient, collect laboratory specimens, or perform
real financial transactions. Rerunning the one-shot test after enrollment
is intentionally unsupported; choose a freshly provisioned synthetic
actor with a deliberate review if another full MFA test is needed.

\`verify-signed-orders-storage-isolated.cjs\` is a repeatable **read-only**
check run from the API image's \`/app/services/api\` directory, inside the
private UAT Docker network and with the distinct isolated API environment.
It confirms two \`SIGNED\` rows with AES-256-GCM encrypted payloads, verifies
their HMAC-SHA256 signatures, rejects altered signed encounter metadata,
checks the synthetic plaintext only after authenticated local decryption
and confirms the two corresponding audit events. It never prints the
payload, encryption key, signing secret or test actor identifiers.

Observed on 2026-10-13 with API source SHA \`0f97c912\`: authenticated
clinical orders **17/17 HTTP PASS**, persisted encryption, signatures,
tamper rejection and audit **2/2 PASS**. The 2026-10-13 clone retained
the original 957-record audit prefix unchanged. Only
\`clinical-orders-uat.contract.test.mjs\` executes inside Forgejo CI;
the other three scripts require explicit isolated-clone confirmation and
are not scheduled against active application deployments.

## Completed synthetic encounter follow-up acceptance

\`follow-up-isolated-uat.mjs\` creates one new **synthetic** doctor and
historical completed clinic encounter in the separate working UAT database,
then requires doctor MFA to create an encrypted DRAFT, revise version 1
into RELEASED version 2 and confirm the assigned patient can read it.
An unrelated patient must receive a denial, an unreleased draft must not be
visible, and a stale \`expectedVersion\` must result in HTTP 409.
The runner is **one-shot**: never run it twice against an enrolled actor or
retarget it to active V4. It requires explicit
\`CAREPOINT_UAT_FOLLOWUP_CONFIRM=CREATE_AND_RELEASE_SYNTHETIC_UAT_ONLY\`
and fails closed on any DB/API identity mismatch. It logs status evidence,
not patients' identifiers, passwords, access tokens, or TOTP seeds.

\`verify-follow-up-storage-isolated.cjs\` is a repeatable read-only
storage check. It confirms exactly two encrypted revisions with authors,
version 2 RELEASED, decrypts them privately with UAT-only local keys and
verifies two audit transitions. Run this checker inside the isolated
Docker network with the isolated API environment; it never exports
decrypted text.

Observed 2026-10-13: draft created HTTP 201; patient draft access 404;
release HTTP 201; correct-patient read HTTP 200; unrelated-patient read
HTTP 404; stale revision HTTP 409. A final query in the one-shot runner
initially used a Prisma relation not present in the schema and was fixed.
The repeatable independent storage check passed 4/4 after that correction,
without re-issuing the follow-up. The first 957 audit-entry hashes remained
identical to the reference clone. CI runs only the four offline static
contracts in \`follow-up-uat.contract.test.mjs\`, never the one-shot runner.

## Synthetic laboratory result lifecycle: private authenticated UAT

The one-shot preparer \`provision-lab-result-uat-fixture.mjs\` creates a
**new test-only clinician with verified medical-license** and a clinic
appointment owned by an existing synthetic patient. Its search for a
non-overlapping future appointment slot prevents PostgreSQL exclusion
constraint violations. The first fixed-slot attempt was atomically rolled
back and left no partial user or appointment; the slot-aware retrial passed.

\`lab-result-lifecycle-isolated-uat.mjs\` requires an exact internal URL,
specific deployment SHA, external test password and explicit one-time
\`CAREPOINT_UAT_LAB_CONFIRM=PERFORM_SYNTHETIC_LAB_LIFECYCLE_ONLY\`.
It signs a synthetic laboratory order via MFA-assured doctor API,
enters an entirely nonclinical result and tests the sequence:
SIGNED -> ENTERED -> VALIDATED -> RELEASED/FULFILLED.
Before release, the correct patient sees state only and **no result data**.
After release, that patient can read the test marker; another patient
is denied. Premature validation/release, duplicate writes, patient
authorship and repeated release are rejected. The script does not
request specimens, contact external providers, issue real prescriptions
or modify active deployments.

\`verify-lab-result-storage-isolated.cjs\` is **repeatable and read-only**:
inside the private API image, it verifies AES-256-GCM encrypted persisted
result, HMAC-SHA256 validation signature, rejection of tampered signed
order ID, private decryption using the UAT-only key and exact sequence of
ENTERED / VALIDATED / RELEASED audit events. Never expose encrypted key
material, TOTP seeds, patient identifiers or tokens in CI evidence.

Observed on 2026-10-13: authenticated lifecycle **20/20 HTTP PASS**;
persisted decryption, signature, tamper and audit **3/3 PASS**; 1,051
audit chain entries, zero broken hash links. This lifecycle runs on API
SHA \`0f97c912040a8a82536c7335afea8a587db2ac0d\`; the latest PR
adds **offline safety contracts only** to its CI. The one-shot script
must not be rerun against an already MFA-enrolled test clinician.

## Pure MOCK financial clearance for telemedicine (no paid transactions)

The \`telehealth-financial-clearance.mock.test.mjs\` file executes the
**actual financial decision engine**, not a copied policy, on eleven
in-memory synthetic scenarios: verified patient receipt, unpaid patient
balance, missing receipt, refund, approved insurance, missing prior
authorization, expired policy, ineligible policy, missing invoice,
unconfirmed appointment, and unsupported clinic modality. Run using
\`node --experimental-strip-types --test .../telehealth-financial-clearance.mock.test.mjs\`
on Node.js 22+. It makes no API, SQL, Stripe, insurance, transport or
external calls, and does not bypass payment configuration.

**Scope limitation:** the current engine specifically handles the
telemedicine joining gate; a passing CLINIC rejection here does **not**
establish that payments have been implemented for in-clinic, home-visit,
medical-transport or emergency dispatch workflows. Those require
separate workflow gates, financial confirmations and authorized E2E
acceptance before claiming system-wide clearance.

## Scheduled clinic/home financial policy: staged, **not yet enforced**

\`decideScheduledCareFinancialClearance\` is an exported **pure decision
function** sharing the reviewed telemedicine receipt/insurance algorithm.
For now it permits only \`TELEMEDICINE\`, \`CLINIC\`, and \`HOME_VISIT\`
modalities and requires exact patient/provider/service/modality agreement,
matching invoice/pricing snapshot, verified receipts (or complete
eligibility and prior authorization) and no refund. Explicitly zero-valued
services must still have a consistent PAID invoice and matching snapshot.
The old \`decideTelehealthFinancialClearance\` remains **telemedicine-only**,
with unchanged API and no implicit broadening of join access.

The new \`scheduled-care-financial-clearance.mock.test.mjs\` tests 21
clinic/home/transport/emergency cases, in addition to 11 telemedicine
cases. **Neither test makes real payments.**

Do **not** claim clinic/home visit startup is blocked by this addition:
the policy is not yet invoked from a transactional start-of-care
controller. There are multiple completion paths (clinical encounter and
provider field jobs) and they must not be confused with service start.
Design an explicit pre-care/check-in/start gate, enforce authorizations
transactionally before any clinical start, and test unauthorized retries,
payment reversals and concurrent status changes. Preserve emergency
clinical access and audit a reviewed emergency financial-deferment
process instead of withholding lifesaving dispatch.

Medical transport request currently has no canonical Invoice link;
scheduled transport must not inherit clinic appointment receipt evidence.
Design that ownership/link and its audit before connecting scheduled
transport authorization. Do not apply financial blocks to emergency
dispatch merely because a payment source is unavailable. This is an
explicit release blocker for expanding scheduled care gates to transport.

## Read-only impact audit against real synthetic UAT billing records

\`audit-scheduled-care-clearance-isolated.mjs\` applies the **same**
\`decideScheduledCareFinancialClearance\` policy to CONFIRMED CLINIC and
HOME_VISIT appointments in the dedicated working-clone database.
It fetches linked invoices, snapshots, receipts, coverage, eligibility,
and prior authorizations and emits **aggregated counts only**, no
patient IDs, insurer policy numbers or financial records. The runner
requires the distinct synthetic-only database, explicit
\`CAREPOINT_UAT_FINANCIAL_AUDIT_CONFIRM=READ_ONLY_SYNTHETIC_COUNTS\`,
and a network-isolated one-time container. Only its static no-write
contract runs in automated CI.

Observed 2026-10-13 (read-only UAT, not active V4):
- CLINIC: 112 confirmed; 65 cleared; 47 PATIENT_PAYMENT_PENDING.
- HOME_VISIT: 108 confirmed; 71 cleared; 37 PATIENT_PAYMENT_PENDING.
- Total 220 confirmed; 136 cleared; 84 pending.
The 100 existing transport requests have **no canonical transport
billing link** in the schema; they are not evaluated or implicitly
marked cleared.

These results quantify migration impact. They do NOT imply that the
current service-start workflows enforce this decision. Do not
automatically block emergency care or force a financial migration
until the distinct pathways, refunds, exception review and
rollback policy have independent E2E evidence.

## Opt-in transactional clinic/home finance verification

The new \`scheduled-care-financial-gate.ts\` uses the **same** policy as
the pure, 21-case clinic/home decision engine, fetching invoice, snapshot,
receipts, eligibility, coverage and authorization **inside the caller's
database transaction after the appointment row has been locked**.
It rejects missing or invalid clearance with HTTP 409. The checks
are inserted ahead of clinical-record creation, encounter finalization
and home-visit service-completion state change. These are defenses
against carrying out or finalizing unauthorized booked visits, not a
substitute for enforcing a genuine check-in/start-of-care endpoint.

To preserve V4 and preexisting historical appointments the runtime
requires \`CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED=true\`; it is
**OFF** if absent. This flag must **not** be activated in active V4 until
payment corrections, consent, clinical start coverage, reversals and
rollback are tested against a verified clone. Emergency ambulance and
transport dispatch are not affected by this gate; emergency clinical
access needs explicit reviewed medical deferment and finance follow-up.

Offline 8-case source contracts assert the calls occur under the
transaction lock and before writes. The additional 12-case mock
\`scheduled-care-transactional-gate.mock.cjs\` uses the actual TypeScript
helper, Node TS transpilation and in-memory Prisma-style billing
responses; it must be run in a locked-down Docker container with
Node dependencies, and does not query a real database or initiate charges.
It is not automatically executed by the lightweight no-dependency CI.
Full service-start API E2E remains pending until the feature is safely
enabled in a dedicated isolated clone with a build of this commit.

The opt-in gate also runs at the **HOME_VISIT ARRIVAL_CONFIRMED**
field-job event (before the event is persisted under the locked
serializable transaction). Simple acknowledgement and checklist
preparation remain available while payment is pending; arrival,
clinical writing and completion require fresh clearance when enabled.
This does not create a universal proof that a provider cannot begin
care without using the app; a fully auditable start-of-care event and
physical check-in integration remain release gates.

## Financial clearance expiry after a clinic/home start

The source-level clinic-start service refuses to fabricate a start audit event
retroactively for appointments with existing clinical records. Under the
opt-in financial gate, the scheduled-care clinic-write and
encounter-finalization paths re-read the current billing/coverage state inside
each serialized transaction, rather than trusting a once-cleared start event.

`scheduled-financial-poststart.mock.test.mjs` applies **the actual** shared
decision engine to 13 pure in-memory post-start transitions (full/partial
refunds, payment reversal, missing/mismatched receipt, expired or inactive
coverage, expired eligibility, rejected or reduced prior authorization,
cancellation, zero-price void and home-visit refund). These are regressions
against *decision behavior*, not evidence of actual card payments.

The existing `clinic-start-runtime.mock.cjs` adds three separate real-service
in-memory checks: refuse backdated starts for legacy clinical notes, deny
further clinical writes after payment reversal, and deny encounter finalization
after insurance revocation. Its injected gate models the finance-revoked
response; no real patient identity, payment, API, database, or signing key is
used. These checks must not be conflated with authenticated HTTP or actual
PostgreSQL concurrent transaction tests.

**Important release rule:** the historic appointment population must be
reconciled before enabling the gate; a legacy clinical note with no
CLINICAL_CARE_STARTED marker is intentionally blocked from a new first start,
not silently backfilled. Emergency dispatch remains unaffected. Keep the gate
off in Entorno-V4 pending approved real-service UAT and rollback rehearsal.

## Prisma serialization-conflict clinic-start handling

\`startClinicEncounter\` now retries **the entire serializable transaction**
only for Prisma \`PrismaClientKnownRequestError\` code \`P2034\`, up to three
attempts. A recoverable conflict reruns the authorization, billing evidence,
appointment lock, prior-note and idempotent-audit checks on a fresh
transaction snapshot. After three conflicts it yields a controlled HTTP 409
response, not a false successful start. Other database failures, rejected
financial clearance and unauthorized principals are **never retried**.

\`clinic-start-runtime.mock.cjs\` exercises single and double synthetic
serialization conflicts, three failed conflicts, unrelated database failure
and denied finances as well as existing start/idempotency and post-start
reversal protections. This validates the behavior of the actual
transpiled service with an in-memory Prisma-style transaction mock.
**PostgreSQL-real concurrent start remains a separate UAT release gate**;
the mock does not validate real database locking or payment processor
atomicity. This modification does not enable the financial flag in active V4.

## Refund settlement under simultaneous clinic finance checks

The billing transaction that settles a gateway-confirmed refund now
retries **only** \`PrismaClientKnownRequestError P2034\`, up to three
serializable attempts. The **complete** transaction is re-run, from
checking the refund's idempotent SUCCEEDED state through claim,
invoice update and negative provider-ledger entry. A third exhausted
conflict returns HTTP 409, without interpreting it as a successful
settlement. Unexpected database/authorization failures are not
retried. No payment gateway call is repeated by this inner helper.

\`billing-refund-concurrency.mock.cjs\` executes the actual TypeScript
BillingService with eight synthetic mock-transaction cases, including
one or two conflicts, exhausted conflicts, already-settled requests,
two simultaneous calls, idempotent ledger posting and infrastructure
failure. **It runs only in a no-network container**, with no real
cards, patients or insurance sources. The light
\`billing-refund-retry.contract.test.mjs\` runs in no-dependency CI and
checks the real source-level safety boundaries.

**Release limitation:** mock serialization is not an actual PostgreSQL
\`Serializable\` test. Actual finance/clinic interleaving, mocked payment
gateway reconciliation after exhausted retries and chargeback/dispute
flows remain UAT gates; never enable scheduled-care finance on active
V4 based solely on these offline PASS results.

## Unsettled refund safety on every scheduled-care clearance check

Financial evidence now **requires** a nonnegative \`pendingRefundCount\`;
absence or malformed count is \`BILLING_INCONSISTENT\`, not permission.
Any \`PENDING\` refund for the exact invoice returns
\`REFUND_REQUIRES_REVIEW\` even while the invoice still says \`PAID\`,
because an external payment service may already have executed the
refund before serializable local settlement finishes.

The **telemedicine** authorization query and the opt-in **clinic/home**
transactional query fetch pending refunds directly from their
corresponding Prisma client/transaction. The aggregate private UAT
auditor groups pending refund counts by exact invoice; it remains
read-only. All cases are repeated across positive card/insurer
scenarios, post-start refunds, missing-evidence negatives, and
transaction-level mocks. Pending refunds do not automatically trigger
a provider request, payment reversal, or emergency transport gate.

Observed read-only on 2026-10-13, **working private clone only**:
CLINIC 114 confirmed (66 CLEARED, 48 PATIENT_PAYMENT_PENDING);
HOME_VISIT 108 confirmed (71 CLEARED, 37 pending);
combined 222 confirmed, 137 cleared, 85 pending.
These figures include two new synthetic clinic fixtures compared to
the previous 220-row baseline. They are not active V4 counts.

**Recovery gap (P0):** if the external PSP confirms a refund but the
local settlement exhausts three database attempts, the refund may stay
PENDING. This financial hold is intentional; operator-mediated PSP
reconciliation, gateway reference durability, and safe re-drive
workflow must be fully designed and tested before enabling production
financial clearance. Do not silently retry an external payment request
with a different idempotency key or mark it SUCCEEDED without evidence.

## Admin pending-refund reconciliation inbox (no PSP side effects)

\`GET /api/v1/admin/finance/refund-reconciliation\` is **read-only**,
requires both finance operation permissions and an ADMIN principal, and
lists a bounded 250-refund oldest-first reconciliation queue with
\`totalPending\` and \`hasMore\` so the operator cannot mistake a
truncated response for an empty backlog. It never invokes the external
payment provider, changes invoice/refund state, posts ledger entries,
or infers that a provider confirmed a refund.

The triage engine flags absent PSP references, missing or refunded
invoices while a refund remains PENDING, suspicious REFUND ledger
entries, and PENDING refunds older than 30 minutes. Each row advises
\`VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT\`; manual verification or a
future provider-specific *read-only* status lookup is required before
any future re-drive. Provider references are **not returned verbatim**,
only a boolean indicating whether a reference is recorded. No patient
names, contact information, payment tokens or gateway credentials
appear in the response.

The lightweight CI source contracts assert role/permission guards,
bounded read-only queries, and absence of PSP or DB mutation calls.
An isolated Node real-service mock tests populated, empty and
truncated queues, provider/doctor/patient denial, anomaly detection,
and exact query constraints; the pure engine tests the flags. No
UAT HTTP proof is claimed until this commit is rebuilt in the
private API and approved authenticated testing is available.

## Admin finance UI — pending refund review, four locales

Finance now links to a dedicated
\`/finance/refund-reconciliation\` screen, backed by the authenticated
GET-only Next proxy at
\`/api/admin/finance/refund-reconciliation\`. This view is **read-only**
and has translated explanatory guidance and discrepancy flags in
English, Spanish, French and Arabic (RTL). The server's
\`totalPending\` and \`hasMore\` remain visible even when the 250-row
backend cap truncates the list; client-side pagination uses a
smaller selectable page size.

No refund settlement, PSP request, bank-account editing or direct
finance action exists on the page. The operator must independently
verify the payment provider's authoritative refund outcome before
any future manual recovery procedure. Existing Finance operations
are not blocked when the new endpoint is unavailable on an older
deployment: the page displays its own read-only error.

Validation: new no-dependency UI source contracts, all four new
TSX/TS files transpiled offline, existing Admin V2 layout smoke, and
the isolated clone contract suite. **A full Admin Next.js typecheck
and visual/UAT browser test remain release gates**: the API-only
toolchain lacks Next.js/CSS typing dependencies. Do not mistake TSX
transpilation for a complete frontend build.
