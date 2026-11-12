# CarePoint V4 — SEC-01 preassignment transport discovery privacy

- Date: 2026-11-12
- Branch: `fix/v4-transport-discovery-privacy-20261112`
- Base: `2fcee0b` (unreleased integration candidate, V3 and deployment untouched)
- Status: SOURCE_BEHAVIOR_PASS, RUNTIME/UAT NOT_RUN, RELEASE_NOT_ACCEPTED

## Approved access rule

Before provider assignment an authenticated credential-eligible responder
may discover only the transport mode, scheduled date/time, **broad**
approximate pickup/destination service area, mobility assistance,
companions and equipment needs, plus a non-patient request ID and
REQUESTED status needed for safe acceptance. No patient ID or name,
phone/callback, exact free-text address, precise coordinates, client
idempotency key, cancellation notes or arbitrary persisted fields may
appear in the raw JSON or mobile discovery card.

After successful assignment, the owning provider may access necessary
operational details under the provider-role permission and ownership
filter; the assigned-jobs read emits a minimal audit event. Competing
providers may not use an acceptance race to obtain the winner's details.

## Changes

- `MedicalTransportService.providerAvailable` now uses a Prisma
  `select` limited to operational fields and the numeric positions
  used locally for coarse-area derivation, then serializes through a
  dedicated **explicit allowlist** `presentDiscovery`. It does not
  invoke `presentOperational` or fetch `patientProfile`.
- `discoveryArea` maps valid coordinates into a deterministic **2° x 2°**
  broad geocell code (`AREA-NN-NNN`). No exact GPS coordinates or
  street-level address is returned. Missing, out-of-range, or
  non-finite coordinates yield `null`; raw address text is **never**
  substituted. The code is deliberately coarse, NOT an ETA, district
  name, or reliable proximity assessment.
- Assigned provider jobs are limited to the authenticated provider
  ID and mode and log `MEDICAL_TRANSPORT_ASSIGNED_DETAILS_VIEWED`
  with provider ID and total count (no PHI in metadata). The
  unchanged assignment transaction already checks both current
  status and null assignee before compare-and-set.
- Flutter available cards select the discovery-safe presentation,
  displaying broad zone, clinical assistance and equipment without
  reading or rendering patient names, exact addresses or GPS.
  Assigned cards continue to show authorized operational details.
  EN/ES/FR/AR show a localized fallback when the broad zone is absent.

## Bounded verification on the isolated source worktree

- Focused RED before server/mobile change: 1/7 PASS; disclosure,
  field whitelist, audit and mobile presentation checks failed.
- Focused GREEN after correction: **9/9 PASS**, now also covering
  competing same-mode provider accept race, single winner with a
  single assignment audit, losing provider isolation, stale/missing
  coordinates, and the four-locale UI source contract.
- Combined source-contract suite: **166/166 PASS**.
- Independent Admin/Patient/API source smoke: **105/105 PASS**.
  These are **271/271 source-only tests**, not live/UAT cases.
- Three existing transport source scripts: exit 0 for provider split,
  location services and healthcare picker.
- Cached TypeScript source transpilation: **0 parser diagnostics**.
  Git whitespace check: PASS.

## Boundaries and remaining release gates

No Node 22/npm 10 Next/Nest build or typecheck, PostgreSQL/Prisma
runtime, Flutter SDK analyze/widget tests, authenticated HTTP response
capture, dispatch-operation workflow, browser/mobile screenshots or
actual clinical UAT occurred. An extracted-service synthetic
transaction is not evidence of production DB concurrency.

The 2-degree zone coding is an interim broad-area design and requires
privacy/operations acceptance before release; sparse-service-area
re-identification and reliable geographic matching require explicit
operational review. An authorized provider still receives patient
details after assignment, so audit retention and access monitoring
also require runtime validation.

**SEC-01 status: source-level remediation implemented; release and
clinical privacy approval still pending verified isolated runtime/UAT.**

No .env/secret or real patient data accessed; no deployment, V3,
protected Git branches, live DB, port, or container changed.
