# CarePoint V4 — Sixteenth-Wave Clinical Order Read Isolation Design

## Security intent

An authenticated doctor or other provider may read a clinical order when it
**authored that specific order** or has a valid patient treatment relationship
or applicable, unexpired clinical-order read consent. Authorship of *another*
order for the same patient must **not** authorize decrypting an unrelated
provider's order.

## Root cause and evidence

`services/api/src/modules/orders/orders.service.ts` checks target-order
ownership in `orderAccessBasis`, then invokes patient-level
`providerPatientAccessBasis` for a foreign order. The latter returns
`OWN_AUTHORSHIP` when the caller has authored **any** order for that patient,
and `orderAccessBasis` currently accepts this result for the requested
foreign order. Its caller `getOrder` proceeds to `presentOrder`, which may
decrypt prescriptions and laboratory data. By contrast,
`providerPatientOrders` correctly filters `providerId` when its basis is
`OWN_AUTHORSHIP`.

The read-only recon executed actual method bodies with synthetic rows under
Node18: same-patient foreign order was allowed solely because a different
own-authored order existed; negative control was denied and treatment/consent
cases allowed. This is source-path evidence, **not** a real API request,
production patient exposure, or proof of arbitrary patient access.

## Selected minimal fix

Preserve the direct `provider.id === order.providerId` early return granting
`OWN_AUTHORSHIP` for the actual requested order. For a foreign order, accept
fallback only when `providerPatientAccessBasis` returns
`TREATMENT_RELATIONSHIP` or `PATIENT_CONSENT`; reject `OWN_AUTHORSHIP` and null.
Do not modify the patient-level list helper or its providerId filter. This is
a one-site authorization correction rather than a broad role/permission
redesign. No schema, data, controller, or permission changes are required.

Alternatives considered:

- Remove `OWN_AUTHORSHIP` entirely from the shared patient-level helper:
  would incorrectly hide a provider's own orders from its patient-level list.
- Permit all same-patient authored relationships for individual orders:
  reproduces the privacy defect and conflicts with the list restriction.
- Rework lab-result or FHIR authorization at the same time: larger, partly
  unresolved policy surface; separately track and review their call paths.

## Required negative and positive regressions

1. A provider may read an order it authored without an active appointment or
   consent.
2. Provider A may **not** read provider B's order solely because A authored
   another order for the same patient; denied before presentation/decryption,
   and no successful-read audit.
3. An applicable treatment relationship permits the foreign order.
4. Valid versioned patient consent permits the foreign order.
5. Patient-self own-order access remains permitted; another patient's order
   remains denied.
6. Patient-level list with `OWN_AUTHORSHIP` still filters by the requesting
   provider's ID; direct FHIR consumers continue to call the guarded service.

## Strict boundaries

- Change only `services/api/src/modules/orders/orders.service.ts` and one
  new Node18 synthetic test under `services/api/scripts/`.
- No real patient data, database changes, code generation, installs, live
  HTTP, `.env`, deployment, push, merge or release approval.
- No `.ci` content or forbidden-file reads; preserve three existing dirty
  paths untouched. VPS operations only through installed VPS SSH Gateway.
- Run a RED synthetic test against the original source, then GREEN against
  the minimal fix. Mocked source execution does not certify Nest, Prisma,
  encryption, IAM, PostgreSQL or authenticated UAT.
- Cross-provider lab write permissions may be deliberate and require their
  own workflow decision. Do not silently change them in this task.
