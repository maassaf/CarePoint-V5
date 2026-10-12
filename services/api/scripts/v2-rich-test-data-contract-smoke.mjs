import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const rich=readFileSync(new URL("../src/scripts/bootstrap-rich-test-environment.ts",import.meta.url),"utf8");
const patientUat=readFileSync(new URL("../src/scripts/patient-uat-fixtures.ts",import.meta.url),"utf8");
const patientSupplement=readFileSync(new URL("../src/scripts/supplement-v4-patient-uat-data.ts",import.meta.url),"utf8");
const doctorUat=readFileSync(new URL("../src/scripts/doctor-uat-fixtures.ts",import.meta.url),"utf8");
const doctorSupplement=readFileSync(new URL("../src/scripts/supplement-v4-doctor-uat-data.ts",import.meta.url),"utf8");
const apiPackage=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const healthUi=readFileSync(new URL("./v2-patient-clinical-history-ui-smoke.mjs",import.meta.url),"utf8");
const v4Workflow=readFileSync(new URL("../../../.github/workflows/v4-test.yml",import.meta.url),"utf8");

assert.match(rich,/RESET_AND_CREATE_RICH_SYNTHETIC_DATA/);
assert.match(rich,/TRUNCATE TABLE/);
assert.match(rich,/DEFAULT_PATIENT_COUNT = 300/);
assert.match(rich,/HISTORY_DAYS = 330/);
assert.match(rich,/FUTURE_APPOINTMENT_DAYS = 30/);
assert.match(rich,/AVAILABILITY_DAYS = 42/);

for(const value of [
  "Cardiology","Dermatology","Psychiatry","Pediatrics","Neurosurgery","Palliative Medicine",
  "special-education","psychology","clinical-psychology","counseling-psychology","child-adolescent-psychology",
  "neuropsychology","nutrition","ground-medical-transport","air-medical-transport","emergency-ambulance",
]){
  assert.ok(rich.includes(value),value+" is missing from the rich reference catalog.");
}

for(const value of [
  "MeasurementUnit","UnitConversion","ObservationType","ObservationTypeVersion",
  "PatientHealthProfile","Hospitalization","Immunization","MedicalTransportRequest",
  "TransportCompany","TransportCrewMember","TransportUnit",
]){
  const delegate=value.charAt(0).toLowerCase()+value.slice(1);
  assert.ok(rich.includes(value)||rich.includes("prisma."+delegate),value+" coverage is missing.");
}

assert.match(rich,/pac\$\{pad3\(index\)\}/);
assert.match(rich,/dr\$\{pad3\(index\)\}\.\$\{specialty\.suffix\}/);
assert.match(rich,/pr\$\{pad3\(index\)\}\.\$\{category\.suffix\}/);
assert.match(rich,/cardiologyDoctor:"dr001\.CAR"/);
assert.match(rich,/dermatologyDoctor:"dr001\.DER"/);
assert.match(rich,/nutritionProvider:"pr001\.NUT"/);
assert.match(rich,/psychologyProvider:"pr001\.PSI"/);

assert.match(rich,/createPendingOnboardings/);
assert.match(rich,/state:idx%4===0\?"REQUEST_CHANGES":"PENDING_REVIEW"/);
assert.match(rich,/createAvailabilityRequests/);
assert.match(rich,/createTransportData/);
assert.match(rich,/TRANSPORT_REQUEST_COUNT = 180/);
assert.match(rich,/EMERGENCY_TRANSPORT_REQUEST_COUNT = 90/);
assert.match(rich,/historicalCount=Math\.floor\(requestCount\*0\.75\)/);
assert.match(rich,/mode=i%4===0\?"AIR":"GROUND"/);
assert.match(rich,/\(i\*19\)%\(HISTORY_DAYS-14\)/);
assert.match(rich,/\(i\*23\)%\(HISTORY_DAYS-6\)/);
assert.match(rich,/ClinicalEnvelopeService/);
assert.match(rich,/envelope\.encryptRecord/);
assert.match(rich,/createClinicalData/);
assert.match(rich,/futureAvailabilitySlots/);
assert.doesNotMatch(rich,/take:patients\.length\*12/);
assert.match(rich,/totalFutureAppointments=Math\.max\(1,patients\.length\*2\)/);
// Updated UAT coverage: the current allocator spreads picks across the entire
// available window rather than truncating to the earliest chronological slots.
assert.doesNotMatch(rich,/take:patients\.length\*12/);
assert.match(rich,/startOffset=\(\(appointmentOrdinal\+0\.5\)\*slots\.length\)\/totalFutureAppointments/);
assert.match(rich,/providerBusy\.some\(existing=>overlaps\(existing,interval\)\)/);
assert.match(rich,/patientBusy\.some\(existing=>overlaps\(existing,interval\)\)/);
assert.match(rich,/code:"RICH-GROUND-001"/);
assert.match(rich,/code:"RICH-AIR-001"/);
assert.match(rich,/code:"RICH-EMERGENCY-001"/);
assert.match(rich,/roles:\["PILOT","NURSE","PARAMEDIC","EMT","PILOT","NURSE"\]/);
assert.match(rich,/transportCompanies\+\+/);
assert.match(rich,/transportCrewMembers\+\+/);

assert.match(rich,/appointmentOrdinal=patientIndex\*2\+future/);
assert.match(rich,/transportCompany\.create/);
assert.match(rich,/transportCrewMember\.create/);
assert.match(rich,/resourceProviderIds=\[\.\.\.transport\.ground,\.\.\.transport\.air,\.\.\.transport\.emergency\]/);
assert.match(rich,/RICH-EMERGENCY-001/);
assert.match(rich,/providerIds:transport\.emergency/);
assert.match(rich,/roles:\["PARAMEDIC","NURSE","EMT","DRIVER","PARAMEDIC","NURSE"\]/);
assert.match(rich,/transportCompanies/);
assert.match(rich,/transportCrewMembers/);

assert.match(rich,/ensurePatientUatFixtures/);
assert.match(rich,/ensureDoctorUatFixtures/);
assert.match(rich,/generalMedicineDoctor:"dr001\.GEN"/);
assert.match(doctorUat,/preferredUsername\?\.trim\(\) \|\| "dr001\.GEN"/);
assert.match(doctorUat,/providerFollowUpRecommendation\.create/);
assert.match(doctorUat,/recommendationType = "CARE_REVIEW"/);
assert.match(doctorUat,/patientMustBookSeparately: true/);
assert.match(doctorUat,/createHash\("sha256"\)\.update\(JSON\.stringify\(value\)\)/);
assert.match(doctorUat,/type: "LABORATORY"/);
assert.match(doctorUat,/status: "SIGNED"/);
assert.match(doctorUat,/Complete blood count/);
assert.match(doctorUat,/OrdersEnvelopeService/);
assert.match(doctorUat,/OrdersAttestationService/);
assert.match(doctorSupplement,/SUPPLEMENT_DOCTOR_UAT_DATA/);
assert.match(doctorSupplement,/database name must contain test, pilot, staging, uat, demo or sandbox/);
for(const delegate of [
  "clinicalProfileEntry","medicationReminder","carePlan","questionnaireRequest",
  "careConversation","careMessage","emergencyContact","clinicalDocument",
  "patientEducationAssignment","dependentRelation",
]){
  assert.match(patientUat,new RegExp(`prisma\\.${delegate}\\.`),delegate+" Patient UAT coverage is missing.");
}
assert.match(patientUat,/QUESTIONNAIRE_CODE = "UAT_PATIENT_CHECKIN"/);
assert.match(patientUat,/EDUCATION_CODE = "UAT_HOME_CARE"/);
assert.match(patientUat,/sourceKind: "CLINICAL_PROFILE_ENTRY"/);
assert.match(patientUat,/status: "VERIFIED"/);
assert.match(patientUat,/username === "pac001"/);
assert.match(patientUat,/username === "pac002"/);
assert.match(patientUat,/syntheticEvidenceReference = "UAT-GUARDIAN-PAC001-PAC002"/);
assert.match(patientUat,/syntheticEvidence\.relationId !== relation\.id/);
assert.match(patientUat,/releasedToPatient: true/);
assert.match(patientUat,/sourceType: "EXTERNAL_REFERENCE"/);
assert.match(patientUat,/prisma\.insuranceCoverage/);
assert.match(patientUat,/payerCode: "UAT-PAYER"/);
assert.match(patientUat,/payerName: "CarePoint Synthetic Insurance"/);
assert.match(patientUat,/displayLabel: "Synthetic UAT medical coverage"/);
assert.match(patientUat,/contextKind: null/);
assert.match(patientUat,/contextId: null/);
assert.doesNotMatch(patientUat,/contextKind: "APPOINTMENT"/);
assert.doesNotMatch(patientUat,/sourceType: "SYNTHETIC_UAT"/);
assert.match(patientUat,/context: "PRE_VISIT"/);
assert.match(patientUat,/OrdersEnvelopeService/);
assert.match(patientUat,/OrdersAttestationService/);
assert.match(patientUat,/type: "PRESCRIPTION"/);
assert.match(patientUat,/status: "SIGNED"/);
assert.match(patientUat,/refills: 2/);
assert.match(patientUat,/refillRequestEnvelopeData/);
assert.match(patientUat,/status: "REQUESTED"/);
assert.match(patientUat,/ALERT_POLICY_CODE = "UAT_PATIENT_BP_ALERT"/);
assert.match(patientUat,/prisma\.alertPolicy\./);
assert.match(patientUat,/prisma\.alertPolicyVersion\./);
assert.match(patientUat,/prisma\.carePlanAlertRule\.create/);
assert.match(patientUat,/prisma\.carePlanAlertRuleRevision\.create/);
assert.match(patientUat,/comparator: "GTE"/);
assert.match(patientUat,/thresholdValue: 140/);
assert.match(patientUat,/severity: "WARNING"/);
assert.match(patientUat,/patientActionKey: "CONTACT_CARE_TEAM"/);
assert.match(patientUat,/ruleId: alertRule\.id/);
assert.match(patientUat,/ruleVersion: alertRule\.version/);
assert.doesNotMatch(patientUat,/context: "Synthetic Patient UAT health check-in"/);
assert.match(patientSupplement,/SUPPLEMENT_PATIENT_UAT_DATA/);
assert.match(patientSupplement,/database name must contain test, pilot, staging, uat, demo or sandbox/);
assert.equal(
  apiPackage.scripts["db:v4-supplement-patient-uat"],
  "node dist/scripts/supplement-v4-patient-uat-data.js",
);
assert.equal(
  apiPackage.scripts["db:v4-supplement-doctor-uat"],
  "node dist/scripts/supplement-v4-doctor-uat-data.js",
);

assert.match(healthUi,/Directionality\\\(\\s\*textDirection:/);
for(const envName of [
  "ORDER_KEY_PROVIDER",
  "ORDER_ENVELOPE_KEY_ID",
  "ORDER_ENVELOPE_KEY_BASE64",
  "ORDER_SIGNING_PROVIDER",
  "ORDER_SIGNING_KEY_ID",
  "ORDER_SIGNING_SECRET_BASE64",
]){
  assert.match(v4Workflow,new RegExp("^\\s+"+envName+":","m"),envName+" is missing from the V4 rich-data runtime workflow.");
}


console.log("Rich test dataset and v2:health-profile CI contract acceptance passed");