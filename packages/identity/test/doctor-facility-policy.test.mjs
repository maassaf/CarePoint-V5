import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

// Node >=22 uses the real TypeScript source loader; V4 VPS Node18 has no TS
// loader/tsc, so the fallback evaluates the unaltered policy function BODIES.
// This is a unit smoke, never a package build or endpoint integration test.
const sourceUrl = new URL("../src/doctor-facility-policy.ts", import.meta.url);

function node18ContractLoader() {
  const source = readFileSync(sourceUrl, "utf8");
  const startMarker = "// FACILITY_POLICY_RUNTIME_BEGIN";
  const endMarker = "// FACILITY_POLICY_RUNTIME_END";
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker);
  assert.ok(start >= 0 && end > start, "expected actual production policy runtime markers");
  const body = source.slice(start + startMarker.length, end);
  const untyped = body.replace(
    /export function (decideDoctorFacility(?:Boundary|Transfer))\(input: (DoctorFacility(?:Boundary|Transfer)Input)\): (DoctorFacility(?:Boundary|Transfer)Decision) \{/g,
    "function $1(input) {",
  );
  assert.ok(!untyped.includes("export function"), "runtime extraction must eliminate both TypeScript signatures");
  return runInNewContext(`${untyped}\n({ decideDoctorFacilityBoundary, decideDoctorFacilityTransfer })`, Object.create(null));
}

const policies = Number(process.versions.node.split(".")[0]) >= 22
  ? await import(sourceUrl.href)
  : node18ContractLoader();
const { decideDoctorFacilityBoundary, decideDoctorFacilityTransfer } = policies;
const result = (value) => JSON.parse(JSON.stringify(value));

const sameClinic = {
  role: "DOCTOR",
  providerActive: true,
  doctorFacilityId: "facility-a",
  doctorFacilityActive: true,
  resourceFacilityId: "facility-a",
  resourceFacilityActive: true,
};

test("same facility is a prerequisite, not a complete clinical authorization grant", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary(sameClinic)), { allowed: true, scope: "SAME_FACILITY" });
});

test("untrusted historical authorship hint cannot override facility mismatch", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary({
    ...sameClinic,
    doctorFacilityId: "facility-b",
    resourceFacilityId: "facility-a",
    isResourceAuthor: true,
  })), { allowed: false, reason: "FACILITY_MISMATCH" });
});

test("untrusted consent/relationship hints cannot override facility mismatch", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary({
    ...sameClinic,
    doctorFacilityId: "facility-b",
    hasPatientConsent: true,
    hasTreatmentRelationship: true,
  })), { allowed: false, reason: "FACILITY_MISMATCH" });
});

test("inactive doctor and non-doctor caller are denied", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, providerActive: false })), { allowed: false, reason: "DOCTOR_INACTIVE" });
  assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, role: "ADMIN" })), { allowed: false, reason: "ROLE_NOT_DOCTOR" });
  assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, role: "OTHER_PROVIDER" })), { allowed: false, reason: "ROLE_NOT_DOCTOR" });
});

test("missing and whitespace-only doctor facility are denied", () => {
  for (const facilityId of [undefined, null, "", "  "]) {
    assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, doctorFacilityId: facilityId })), { allowed: false, reason: "DOCTOR_FACILITY_UNASSIGNED" });
  }
});

test("missing and whitespace-only clinical resource owner are denied", () => {
  for (const facilityId of [undefined, null, "", "  "]) {
    assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, resourceFacilityId: facilityId })), { allowed: false, reason: "RESOURCE_FACILITY_UNASSIGNED" });
  }
});

test("suspended or archived doctor facility denies even matching facility IDs", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, doctorFacilityActive: false })), {
    allowed: false, reason: "DOCTOR_FACILITY_INACTIVE",
  });
});

test("inactive clinical resource owner facility denies even matching facility IDs", () => {
  assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, resourceFacilityActive: false })), {
    allowed: false, reason: "RESOURCE_FACILITY_INACTIVE",
  });
});

test("missing or untrusted facility activity flags fail closed", () => {
  for (const flag of [undefined, null, "ACTIVE", 1]) {
    assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, doctorFacilityActive: flag })), {
      allowed: false, reason: "DOCTOR_FACILITY_INACTIVE",
    });
    assert.deepEqual(result(decideDoctorFacilityBoundary({ ...sameClinic, resourceFacilityActive: flag })), {
      allowed: false, reason: "RESOURCE_FACILITY_INACTIVE",
    });
  }
});

const safeTransfer = {
  actorHasTransferAuthority: true,
  currentFacilityId: "facility-a",
  targetFacilityId: "facility-b",
  targetFacilityActive: true,
  futureAppointmentsReconciled: true,
};

test("doctor transfer permits only a distinct active target after future encounters are reconciled", () => {
  assert.deepEqual(result(decideDoctorFacilityTransfer(safeTransfer)), { allowed: true, effect: "ACTIVE_ASSIGNMENT_ONLY" });
});

test("unauthorized doctor transfer is denied before any other decision", () => {
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, actorHasTransferAuthority: false })), { allowed: false, reason: "TRANSFER_AUTHORITY_REQUIRED" });
});

test("transfer denies missing/same/inactive facilities", () => {
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, currentFacilityId: "" })), { allowed: false, reason: "CURRENT_FACILITY_UNASSIGNED" });
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, targetFacilityId: "" })), { allowed: false, reason: "TARGET_FACILITY_UNASSIGNED" });
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, targetFacilityId: "facility-a" })), { allowed: false, reason: "SAME_FACILITY" });
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, targetFacilityActive: false })), { allowed: false, reason: "TARGET_FACILITY_INACTIVE" });
});

test("transfer cannot silently carry future appointments or rewrite historical owner", () => {
  assert.deepEqual(result(decideDoctorFacilityTransfer({ ...safeTransfer, futureAppointmentsReconciled: false })), { allowed: false, reason: "FUTURE_APPOINTMENTS_UNRECONCILED" });
  const approved = decideDoctorFacilityTransfer(safeTransfer);
  assert.equal(approved.effect, "ACTIVE_ASSIGNMENT_ONLY");
  assert.equal(Object.hasOwn(approved, "historicalFacilityId"), false);
});

test("identity public index re-exports the isolated policy module for later integration", () => {
  const index = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(index, /export \* from "\.\/doctor-facility-policy\.js";/);
});
