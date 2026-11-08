# CarePoint V4 — Fourteenth-Wave Transport Healthcare Ownership Design

## Intent

The patient transport healthcare-center picker must only offer an active,
address-validated clinic location when an eligible active CLINIC service belongs
to the **same provider** as that location. A cross-provider reference in a
service delivery context must not make another provider's center eligible.

## Current behavior and root cause

`TransportSavedLocationsService.healthcareCenters()` gathers active CLINIC
modalities, discards their service-provider ownership by selecting only
`serviceId`, gathers clinic delivery contexts without `serviceId`, and then
displays active, validated locations by ID. The final provider-status lookup
does not establish that a location belongs to the provider offering the
service. The schema stores `ServiceDeliveryContext.serviceId`,
`ProviderLocation.providerId`, and `Service.providerId` separately; no schema
migration is needed. The scheduling write path already enforces matching
ownership, but the transport read projection must defend against stale,
legacy, or inconsistent rows.

## Selected approach

Carry the eligible `service.providerId` in the modality query, retain
`serviceId` in each selected delivery context, and build a location-ID to
eligible-provider-ID map. Include a location only when its actual `providerId`
is among the eligible providers for that *same* location ID. Preserve a
location referenced by its own provider even if another provider also has an
invalid reference to it.

Alternatives considered:

- **Database migration or new relational constraints:** broader operational
  risk and not required for the read-side fix.
- **Changing only provider ACTIVE checks:** insufficient, because both
  providers can be ACTIVE while the ownership pair is invalid.

## Invariants and explicit non-goals

- Preserve the existing method, route, JSON result shape, display labels,
  search normalization, provider-status validation, and 50-item response cap.
- Preserve the existing 500/500/200 pre-filter caps in this narrow fix;
  pre-filter search completeness remains a separately tracked limitation.
- No database or environment changes; no secrets, no live patient data, no
  deployment, push, or promotion.
- Work only in the isolated candidate branch. Never read `.ci` content or the
  protected files; do not stage the three pre-existing dirty files.
- Add dependency-free Node 18 synthetic behavioral proof using the actual
  `healthcareCenters` method extracted in memory from TypeScript (minimal,
  asserted syntax erasure), not an independently reimplemented algorithm.
  This is not Nest, Prisma, PostgreSQL, or authenticated UAT certification.

## Acceptance

1. A service owned by provider A that references provider B's location does
   not expose B's location.
2. Valid A→A and B→B service-location pairs are exposed once each.
3. A mixed invalid A→B plus valid B→B context still exposes B's location.
4. Empty eligible modalities and excessive query lengths keep existing
   behavior; no patient/provider identity leaks in assertions/logs.
5. Existing transport Phase 5 and healthcare-picker source-contract checks
   still pass.
