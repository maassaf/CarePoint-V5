# ADM-02 — Status-only clinical measurement-unit activation

Date: 2026-11-08
Project: CarePoint V4
Status: Design proposed for approval; no product-code implementation yet

## Intent and evidence

Preserve the existing safety rule that a measurement unit referenced by an **ACTIVE** observation-type version cannot be deactivated through an alternate API path. In `services/api/src/modules/observation/observation.service.ts`, `updateUnit` currently accepts and writes `active` without the in-use check present in `setUnitActive(false)` (source locations approximately 135–172). Both controllers require `CATALOG_MANAGE` permission. First-party Admin request construction was independently read from `apps/admin/components/ClinicalMetricsManager.tsx:114–124`: `createUnit` sends only `dimension`/`labels` on the generic PATCH, while `toggleUnit` sends `{active:!item.active}` on `/status`.

## Approaches and decision

- **A — Status-only activation (selected by user on 2026-11-08):** Reject any `active` property in the generic unit-details PATCH, even `true`, `false`, or `null`; accept label/dimension edits as before. Require the guarded `/status` endpoint to change activation. Removes the bypass with a narrow, deliberate API contract change.
- **B — Guard both endpoints (not selected):** Keep `active` in generic PATCH and reuse the same in-use policy. More compatible with unknown external callers, but leaves two state-mutation paths and more cases to coordinate.

## Required behavior

1. At entry to `ObservationService.updateUnit`, normalize `null`/`undefined` details payloads to an empty object, consistently with the existing controller. Reject arrays and other non-null non-object values with HTTP 400, not a TypeError/500. For object payloads, reject an **own** `active` property with HTTP 400 **before lookup or any write**, including `false`, `true`, `null`, `undefined`, strings, numbers or objects. Use safe own-property detection (`Object.prototype.hasOwnProperty.call`), not truthiness or the payload's own `hasOwnProperty`. Return a clear message directing clients to `/status`; do not silently strip the field.
2. Remove `active` from the generic unit-details `UpdateUnitInput` type and persistence projection. The generic PATCH continues to support permitted metadata changes (`labels`, `dimension`) and existing `CATALOG_MANAGE` authorization. No `active` value is modified as a side effect.
3. The dedicated `/status` PATCH remains the only public endpoint for changing **an existing unit's** activation flag; creating a unit may continue to initialize it as active. Preserve strict boolean validation, the in-use conflict (HTTP 409), and permission checks. Do not weaken its canonical/allowed-unit checks for **any ACTIVE version**, irrespective of the parent metric's active flag.
4. Existing first-party Admin edit and toggle flows continue using their current separate endpoints. Document the API change for other callers; an older caller trying to set `active` in generic PATCH must receive an explicit validation error.

## Tests and evidence gate

- RED before implementation: generic PATCH with an own `active` value of `false`, `true`, `null`, `undefined`, `"false"`, `0` or `{}` is rejected before any write. A combined metadata + `active` payload must not partly update labels/dimension; a metadata-only PATCH preserves either initial `active` value. Include a payload with its own `hasOwnProperty` field.
- Assert nullish details body follows existing empty-body normalization; arrays and non-null primitives receive HTTP 400, not 500. Test service behavior and controller HTTP response as available, rather than relying solely on source-string checks.
- Preserve status regression: `false` blocks units used as canonical **or** allowed units in any ACTIVE version, even if the parent metric is inactive; units used only by non-ACTIVE versions or unused may be disabled. `true` is allowed under existing rules. Status rejects missing/null/string/number active values; blocked deactivation remains HTTP 409.
- Preserve `CATALOG_MANAGE` permission denial; existing first-party Admin UI calls remain unchanged.
- Run available isolated tests and source contracts. If Node 22, dependencies, Flutter or PostgreSQL are unavailable, mark the corresponding integration tests **NOT_RUN** rather than PASS.

## Scope and boundaries

Expected change: observation service DTO/update logic, focused tests, and short API-contract documentation if needed. No DB schema or test-data regeneration, no secrets, no `.env`, no VPS deployment, no impact to V3, `main` or live services. Keep Git author `NetCTC <netctc@gmail.com>` and use the isolated candidate branch.

## Remaining risk and follow-on

The existing dedicated `/status` check and its final update are not shown to be coordinated transactionally with concurrent metric-version activation. This design closes the *generic update bypass*; it **does not** establish race-free enforcement of the broader invariant. A separate concurrency test and transaction/locking design are required before a release claim. No runtime security exploit or human UAT PASS is asserted.
