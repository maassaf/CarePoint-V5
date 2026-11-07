import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/scripts/bootstrap-rich-test-environment.ts", import.meta.url), "utf8");
const specialties = source.split("const SPECIALTIES: SpecialtySeed[] = [")[1]?.split("\n];")[0];
const categories = source.split("const PROVIDER_CATEGORIES: CategorySeed[] = [")[1]?.split("\n];")[0];

function rows(catalog, identifier) {
  assert.ok(catalog, identifier + " catalog declaration missing");
  const pattern = new RegExp("^\\s*\\{\\s*" + identifier + ':\\s*"([^"]+)",\\s*suffix:\\s*"([^"]+)",\\s*name:\\s*"([^"]+)"', "gm");
  return [...catalog.matchAll(pattern)].map(match => ({ identifier: match[1], suffix: match[2], name: match[3] }));
}
function unique(values, label) {
  assert.equal(new Set(values).size, values.length, label + " must be unique");
}

test("74 distinct medical specialties create 148 active doctors by default", () => {
  const list = rows(specialties, "code");
  assert.equal(list.length, 74, "specialty catalog count");
  unique(list.map(entry => entry.identifier), "specialty codes");
  unique(list.map(entry => entry.suffix), "doctor username suffixes");
  assert.match(source, /DEFAULT_DOCTORS_PER_SPECIALTY = 2;/);
  assert.equal(list.length * 2, 148);
});

test("70 distinct provider categories create 140 active other providers by default", () => {
  const list = rows(categories, "slug");
  assert.equal(list.length, 70, "provider-category catalog count");
  unique(list.map(entry => entry.identifier), "provider-category slugs");
  unique(list.map(entry => entry.suffix), "provider username suffixes");
  assert.match(source, /DEFAULT_PROVIDERS_PER_CATEGORY = 2;/);
  assert.equal(list.length * 2, 140);
});

test("synthetic patient and applicant cohorts remain independent from active counts", () => {
  assert.match(source, /DEFAULT_PATIENT_COUNT = 300;/);
  assert.match(source, /for\(const \[idx,specialty\] of SPECIALTIES\.slice\(0,8\)/);
  assert.match(source, /for\(const \[idx,slug\] of /);
});

test("24 units and 30 clinically typed observation definitions refer to declared units", () => {
  const unitsBlock = source.split("const UNITS = [")[1]?.split("] as const;")[0];
  const metricsBlock = source.split("const METRICS = [")[1]?.split("] as const;")[0];
  assert.ok(unitsBlock, "unit declarations missing");
  assert.ok(metricsBlock, "metric declarations missing");

  const unitRows = unitsBlock.split("\n").filter(line => /^\s*\{\s*code:/.test(line));
  const metricRows = metricsBlock.split("\n").filter(line => /^\s*\{\s*code:/.test(line));
  const units = unitRows.map(line => line.match(/code:"([^"]+)"/)?.[1]);
  const metrics = metricRows.map(line => {
    const code = line.match(/code:"([^"]+)"/)?.[1];
    const unit = line.match(/unit:"([^"]+)"/)?.[1];
    const allowedText = line.match(/allowed:\[([^\]]+)\]/)?.[1] || "";
    const allowed = [...allowedText.matchAll(/"([^"]+)"/g)].map(match => match[1]);
    const min = Number(line.match(/min:([0-9.]+)/)?.[1]);
    const max = Number(line.match(/max:([0-9.]+)/)?.[1]);
    return {code, unit, allowed, min, max};
  });
  assert.equal(units.length, 24, "measurement units catalog count");
  assert.equal(metrics.length, 30, "versioned observation types catalog count");
  unique(units, "unit codes");
  unique(metrics.map(item => item.code), "observation type codes");
  for(const item of metrics){
    assert.ok(units.includes(item.unit), item.code + ": primary unit missing");
    for(const alternative of item.allowed) assert.ok(units.includes(alternative), item.code + ": alternative unit missing: " + alternative);
    assert.ok(item.allowed.includes(item.unit), item.code + ": primary unit not allowed");
    assert.ok(item.max > item.min, item.code + ": invalid numeric range");
  }
});

test("every seeded Other Provider category uses recognized families and modalities", () => {
  const recognizedFamilies = new Set([
    "NURSING","THERAPY","NON_DOCTOR_HEALTHCARE","BEHAVIORAL_HEALTH","SPECIAL_EDUCATION",
    "SOCIAL_CARE","ALLIED_HEALTH","PHARMACY","LABORATORY","DIAGNOSTIC","HOME_HEALTH",
    "HEALTH_EDUCATION","MEDICAL_TRANSPORT_GROUND","MEDICAL_TRANSPORT_AIR",
    "EMERGENCY_AMBULANCE","EMERGENCY_CARE","CARE_COORDINATION",
  ]);
  const supportedModalities = new Set(["CLINIC","TELEMEDICINE","HOME_VISIT"]);
  const categoryRows = categories.split("\n").filter(line => /^\s*\{\s*slug:/.test(line));
  assert.equal(categoryRows.length, 70);
  for(const line of categoryRows){
    const slug=line.match(/slug:"([^"]+)"/)?.[1];
    const family=line.match(/family:"([^"]+)"/)?.[1];
    const credentialText=line.match(/credentialTypes:\[([^\]]+)\]/)?.[1];
    const modalitiesText=line.match(/modalities:\[([^\]]*)\]/)?.[1];
    const credentials=[...(credentialText||"").matchAll(/"([^"]+)"/g)].map(match=>match[1]);
    const modalities=[...(modalitiesText||"").matchAll(/"([^"]+)"/g)].map(match=>match[1]);
    assert.ok(recognizedFamilies.has(family), slug+": unknown category family "+family);
    assert.ok(credentials.length > 0, slug+": missing credential requirements");
    for(const value of modalities) assert.ok(supportedModalities.has(value), slug+": unknown modality "+value);
    const transport = family.startsWith("MEDICAL_TRANSPORT") || family === "EMERGENCY_AMBULANCE";
    if(!transport) assert.ok(modalities.length > 0, slug+": requires a modality");
  }
});

test("all 30 observations receive finite synthetic measurements within their declared ranges", () => {
  assert.match(source, /const metricCodes=METRICS\.map\(metric=>metric\.code\)/);
  const metricsBlock = source.split("const METRICS = [")[1]?.split("] as const;")[0];
  assert.ok(metricsBlock);
  const metadata = metricsBlock.split("\n")
    .filter(line => /^\s*\{\s*code:/.test(line))
    .map(line => ({
      code:line.match(/code:"([^"]+)"/)?.[1],
      min:Number(line.match(/min:([0-9.]+)/)?.[1]),
      max:Number(line.match(/max:([0-9.]+)/)?.[1]),
    }));
  assert.equal(metadata.length, 30);
  const fnMatch = source.match(/function metricValue\(code:string,patient:PatientFixture,patientIndex:number,point:number\)\{\n([\s\S]*?)\n\}\n\nasync function createClinicalData/);
  assert.ok(fnMatch, "standalone synthetic metricValue function missing");
  const valueOf = runInNewContext("(function(code,patient,patientIndex,point){" + fnMatch[1] + "\n})", {}, {timeout:1000});
  for(const metric of metadata){
    for(const index of [0,7,27,299]){
      const patient = {baselineWeightKg:60+(index%40),heightCm:155+(index%30)};
      for(const point of [0,1,3,7]){
        const value = valueOf(metric.code, patient, index, point);
        assert.ok(Number.isFinite(value), metric.code + ": value is not finite");
        assert.ok(value >= metric.min && value <= metric.max,
          metric.code + ": " + value + " outside [" + metric.min + ", " + metric.max + "]");
      }
    }
  }
  assert.throws(() => valueOf("UNKNOWN_METRIC_CODE",{baselineWeightKg:70,heightCm:170},0,0),
    /Unsupported synthetic observation code/);
});
