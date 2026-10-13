import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../../../../" + p, import.meta.url), "utf8");
const routes = read("services/api/src/modules/clinical/clinical.module.ts");
const service = read("services/api/src/modules/clinical/clinical.service.ts");
const financial = read("services/api/src/modules/telehealth/scheduled-care-financial-gate.ts");

function sliceBetween(src, from, to) {
  const at = src.indexOf(from);
  const end = src.indexOf(to, at + from.length);
  assert.ok(at >= 0 && end > at, "Expected source method boundaries");
  return src.slice(at, end);
}
const start = sliceBetween(service, "async startClinicEncounter(", "async writeRecord(");
const write = sliceBetween(service, "async writeRecord(", "async getEncounter(");
const complete = sliceBetween(service, "async finalizeEncounter(", "private async assertClinicCareStarted(");

test("start retries only bounded P2034 serializable conflicts", () => {
  assert.match(start, /retryClinicStartSerializationConflicts/);
  assert.match(service, /error instanceof Prisma\.PrismaClientKnownRequestError/);
  assert.match(service, /error\.code !== "P2034"/);
  assert.match(service, /attempt <= 3/);
  assert.match(service, /attempt === 3/);
});

test("start route is protected, no-store and limited to clinical record writers", () => {
  assert.match(routes, /@Post\("appointments\/:appointmentId\/start"\)/);
  const startRoute = routes.indexOf('@Post("appointments/:appointmentId/start")');
  assert.match(routes.slice(startRoute - 100, startRoute), /RequirePermissions\("CLINICAL_RECORD_WRITE"\)/);
  assert.match(routes.slice(startRoute, startRoute + 350), /@Header\("Cache-Control", "no-store"\)/);
  assert.match(routes.slice(startRoute, startRoute + 350), /startClinicEncounter/);
});
test("start refuses flag-off environments, wrong provider and wrong modality", () => {
  assert.match(start, /scheduledCareFinancialGateEnabled\(\)/);
  assert.match(start, /ForbiddenException/);
  assert.match(start, /appointment\.providerId !== provider\.id/);
  assert.match(start, /appointment\.modality !== "CLINIC"/);
  assert.match(financial, /CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED/);
});
test("serialized source orders locking before authorization and audit", () => {
  const a = start.indexOf("reserveIntegrityChainForSerializableTransaction");
  const b = start.indexOf("FOR UPDATE");
  const c = start.indexOf("assertScheduledCareFinancialClearance(tx, locked)");
  const d = start.indexOf('action: "CLINICAL_CARE_STARTED"');
  assert.ok(a >= 0 && a < b && b < c && c < d);
  assert.match(start, /TransactionIsolationLevel\.Serializable/);
  assert.match(start, /locked\.status !== "CONFIRMED"/);
});
test("start is idempotent using a persisted audited action", () => {
  assert.match(start, /if \(previous\) \{/);
  assert.match(start, /previous\.actorId !== principal\.accountId/);
  assert.match(start, /alreadyStarted: true/);
  assert.match(start, /alreadyStarted: false/);
  assert.match(start, /writeClinicalInTransaction/);
  assert.match(start, /objectType: "APPOINTMENT"/);
});
test("initial audited start cannot be fabricated after legacy notes already exist", () => {
  const prior = start.indexOf("tx.clinicalRecord.count(");
  const event = start.indexOf('action: "CLINICAL_CARE_STARTED"',prior);
  assert.ok(prior >= 0 && event > prior);
  assert.match(start, /Existing clinical records require review before an audited clinic start/);
});

test("post-start clinical writing rechecks current finances and start evidence", () => {
  const a = write.indexOf("assertScheduledCareFinancialClearance(tx, locked)");
  const b = write.indexOf("assertClinicCareStarted(tx, locked.id, principal.accountId)");
  const c = write.indexOf("clinicalRecord.create(");
  assert.ok(a >= 0 && a < b && b < c);
  assert.match(write, /scheduledCareFinancialGateEnabled\(\)/);
});
test("finalization rechecks clearance and refuses missing start event", () => {
  const a = complete.indexOf("assertScheduledCareFinancialClearance(tx, locked)");
  const b = complete.indexOf("assertClinicCareStarted(tx, locked.id, principal.accountId)");
  const c = complete.indexOf("appointment.update(");
  assert.ok(a >= 0 && a < b && b < c);
});
test("clinical start is absent from emergency and transport dispatch", () => {
  assert.match(start, /modality !== "CLINIC"/);
  assert.match(financial, /\["CLINIC", "HOME_VISIT"\]/);
  assert.doesNotMatch(start, /EMERGENCY_(BYPASS|EXCEPTION)/);
});
test("start evidence retains actor, appointment and assigned provider", () => {
  assert.match(start, /actorId: principal\.accountId/);
  assert.match(start, /patientId: locked\.patientId/);
  assert.match(start, /providerId: provider\.id/);
  assert.match(service, /private async assertClinicCareStarted/);
});
