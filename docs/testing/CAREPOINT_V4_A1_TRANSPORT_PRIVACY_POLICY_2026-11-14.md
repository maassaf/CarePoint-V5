# CarePoint V4 — A1 transport privacy and self-assignment

**Decision:** A1 explicitly approved by the project user on 2026-11-14. **Implementation branch:** `policy/v4-a1-transport-privacy-20261114`, isolated from V3/V4 active services. This is permission to implement and test, not clinical UAT approval.

## Operational policy
Eligible providers of the same medical transport modality may view **only** allowlisted, minimized discovery requests (opaque request reference, coarse area, scheduled time, minimal assistance/equipment) and accept available requests. No patient name/ID, callback, precise coordinates, address, clinical free text or direct operational details may appear before an atomic single-winner assignment. A new authorization check precedes each request-board read; only currently ACTIVE user/provider/category with current required credentials can view it. The serializable assignment transaction separately rechecks provider, credentials, fleet readiness and compare-and-set.

## Source delta
`services/api/src/modules/transport/transport.module.ts`: strengthen `requireTransportResponder` with live user status, category activity and required credential validity. The existing minimized DTO, GROUND/AIR scoping, fleet/credential checks and serializable assignment remain intact. No production PHI or dispatch was used.

`services/api/scripts/v4-transport-discovery-privacy.test.mjs`: add negative fixtures for suspended accounts/providers, inactive categories, wrong provider class, missing/expired/rejected credentials and correct GROUND/AIR eligibility.

## Verification and limitations
- Isolated source regression: **510/510 PASS, 36 source files**. Log: `/opt/carepoint-v4/validation/v4-policy-a1-source-regression-20261114.log`.
- Synthetic role checks are executed against source-extracted methods. This is not authenticated HTTP or PostgreSQL clinical UAT.
- The target cases TR-NEG-01/03/04/05 remain **without UAT PASS**. Required: exact-SHA disposable API, two eligible GROUND providers and one AIR provider, real credential expiry/revocation, raw DTO inspection, concurrent accept/replay, independent evidence signatures.
- No changes to active V3/V4, live patients or other services.
