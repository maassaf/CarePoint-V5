-- Align database constraints with TransportAdvancedLifecycleService destination-change vocabulary.
ALTER TABLE "TransportRouteRevision"
  DROP CONSTRAINT IF EXISTS "TransportRouteRevision_reason_check",
  DROP CONSTRAINT IF EXISTS "TransportRouteRevision_source_check";

ALTER TABLE "TransportRouteRevision"
  ADD CONSTRAINT "TransportRouteRevision_reason_check"
    CHECK ("reasonCode" IN (
      'TRAFFIC','DIVERSION','ROAD_CLOSURE','WEATHER','FACILITY_DELAY','OPERATIONAL_UPDATE',
      'FACILITY_UNAVAILABLE','DISPATCH_REDIRECT','PATIENT_REQUEST','OPERATIONAL_CHANGE'
    )),
  ADD CONSTRAINT "TransportRouteRevision_source_check"
    CHECK ("source" IN ('PROVIDER_MANUAL','DISPATCH_UPDATE','PROVIDER_DESTINATION_CHANGE'));
