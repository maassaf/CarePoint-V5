# CarePoint V4 — Eleventh-wave master-data and transport picker design

Date: 2026-11-08. Baseline isolated candidate `bf41064eb8534b634c2085a3731ce388d85d7aea`, branch `candidate/v4-ci-admin-otp-catalog-20261107`.

## Constraints

No deployment, push, merge, V3/live operations, schema migration, dependency installation, environment-file modification or synthetic-data regeneration. Preserve three pre-existing user-owned dirty files; do not inspect protected workflow/auth smoke paths. Available VPS Node is 18 while project needs Node 22 and Flutter/Dart is absent. New Node tests are **source/model contracts only** and cannot certify Nest/Prisma or Flutter runtime behavior.

## Choice A — Admin specialty/category activation and hierarchy

Existing Admin CRUD already supports specialties and provider categories, including active toggles and reference-preserving deactivation. The backend `updateSpecialty`/`updateCategory` currently uses `Boolean(input.active)`; JSON `"false"` is truthy and silently activates a record. `updateSpecialty` also rejects direct self-parent but allows a descendant to become its ancestor (A→B→A), producing a cyclic category hierarchy. Neither is prevented by the self-referential Prisma foreign key.

Chosen approach: validate the `active` field's actual boolean type before any metadata write, for both specialty/category create and update if supplied; never coerce via truthiness. Preserve absent `active` defaults and deactivation DELETE semantics. For parent changes, validate the whole ancestor chain using a bounded/visited walk before writing; reject direct/deeper cycles, pre-existing corrupt ancestry, and missing parent, while preserving clearing root and unrelated reparent. No schema/permission/BFF/API route change.

Alternatives rejected: trusting the UI because the API accepts arbitrary JSON; silently normalizing truthy/falsey strings; filtering descendant options in UI as the sole defense. A UI-level descendant exclusion may be a later usability enhancement, but server enforcement is needed even for direct API calls.

Concurrently reparenting different nodes can still create a write-skew cycle unless transactions/locking coordinate updates. The proposed deterministic sequential check does not claim PostgreSQL concurrency safety; record that as a separate DB-backed gate.

## Choice B — Search the healthcare center catalog in transport pickup and destination

The transport patient UI currently fetches only `transportHealthcareCenters()` without query and presents a static list. The API client already supports `query` and the backend searches provider name/center label/address, but trims results to 50. A valid center outside that first response is not selectable in the existing picker.

Chosen approach: add a localized query field/search action to the same healthcare-center selector, using existing `transportHealthcareCenters(query: ...)`, safely handling pending/error/no results and retaining manual address entry on cancel/failure. Reuse the same picker for pickup and destination; only the chosen endpoint gets the returned `TransportLocation`. Keep address-only waypoints, optional coordinates, route preview and Ground/Air booking rules unchanged. No mandatory geocoding, map SDK, new API endpoint, or provider routing configuration.

Alternatives rejected: fetching the entire catalog into a local filter (backend already caps results); relying solely on initial 50; requiring coordinates. Upstream search itself has broader pre-filter caps and is not full pagination: preserve that separate backlog limitation.

## Deferred safety designs

Lab-result entry/validation can write an order before a subsequent read denies access. Foreign lab authority is currently category capability without trusted order delegation or facility membership; choose between existing relationship/consent bridge, explicit order-specific delegation, and new facility-based ownership before implementation. Credential re-review overwrites current fields, but restricting to PENDING would break the documented corrected-evidence workflow; append-only audit/provenance and privacy/retention policy require separate design. This wave does not modify either area.

## Gates

For each of the two chosen changes: focused RED on unchanged source, smallest code patch, GREEN and prior clean source regressions, independent review. Commit exact paths only, keep user dirty paths out of index, and report Node22/Nest/Prisma/Flutter/PostgreSQL/authenticated UAT as NOT_RUN.
