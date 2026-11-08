# CarePoint V4 Transport Map Selection Form Coherence — Design

Date: 2026-11-08
Status: narrow UI-only fix selected under the existing user instruction to advance unblocked work
Candidate base: `f23fc64334e11d9ccfca8408108f70463c448bcf`

## Intent and observed failure

Patient transport requests must not submit an old saved-center address paired with a newly picked map point. In `apps/patient-mobile/lib/patient_transport.dart`, `_pickOnMap` changes latitude/longitude unconditionally but assigns address only if `location.hasAddress` (`:724–732`). `_resolveTransportLocation` can return a valid coordinates-only map point if reverse geocoding fails (`:82–102`, map dialog `:1427–1442`). After saved center A, selecting coordinates-only point B therefore leaves the address A while showing coordinates B. `_formLocation` preserves both values for submission.

## Considered approaches

1. Inline `addressController.text = location.hasAddress ? location.address!.trim() : ''` in `_pickOnMap`: fixes the defect but keeps duplicated field-update logic.
2. **Reuse `_applyFormLocation(location, pickup: pickup)`**: the existing method already updates address and both coordinates in one `setState`, clearing absent address. The saved-center and location-selection flows already use it. Selected for minimal drift.
3. Require reverse geocoding before allowing a map selection: blocks valid coordinate-only selections, conflicts with optional-coordinate workflows, and would add network dependency. Rejected.

## Scope and invariant

- Replace only the `_pickOnMap` inline `setState` field-writing block with `_applyFormLocation(location, pickup: pickup);` after the existing `if (location == null || !mounted) return;` guard.
- Preserve the map dialog, permission checks, optional coordinates, pickup/destination selection, `_formLocation`, submission, route preview, locale, and all backend contracts.
- When the new point has an address, use its trimmed address and coordinates; when address is null, empty or whitespace-only according to `hasAddress`, the displayed address must be cleared while retaining the newly selected coordinate pair. Canceling the picker changes nothing.
- This correction must work identically for pickup and destination.

## Test strategy and acceptance

Extend the existing dependency-free `services/api/scripts/v2-transport-map-picker-smoke.mjs` with a narrow source-contract guard: `_pickOnMap` invokes `_applyFormLocation(location, pickup: pickup)` and no longer includes the conditional assignment that retains the old address; `_applyFormLocation` explicitly clears absent addresses and replaces both coordinates. The guard must fail on the current source (RED) and pass after the single production edit (GREEN). Existing map-provider tests must stay green.

This is a source contract only. It does not execute Dart widgets or verify the live map, geocoder or route service. Full Flutter/visual UAT remains NOT_RUN until a compatible isolated environment is available.

## Guardrails

Candidate branch only, with NetCTC <netctc@gmail.com> attribution. No V3, active services, API/DB writes, `.env`, dependency installs, push, merge or deployment. Preserve the three existing unrelated dirty paths untouched, including their contents; never access denied workflow/release ledger files. VPS operations exclusively through plugin VPS SSH Gateway node `vps-limited`. No change to clinical recipient authorization.
