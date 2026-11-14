// RED-first source-extracted tests. Real TS service methods execute on synthetic collaborators.
// No Nest/Prisma/PostgreSQL/HTTP or patient records are accessed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const src = readFileSync(new URL("../src/modules/transport/transport.module.ts", import.meta.url), "utf8");
function section(start, end) {
  const a = src.indexOf(start), b = src.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, "missing service method boundaries: " + start);
  return src.slice(a, b).trim();
}
const availableMethod = section("  async providerAvailable(", "\n  async providerAccept(");
const jobsMethod = section("  async providerJobs(", "\n  async providerUpdate(");
const operationalMethod = section("  private async presentOperational(", "\n  private async presentWithProvider(");
const withProviderMethod = section("  private async presentWithProvider(", "\n  private present(");
const presentMethod = section("  private present(", "\n  private async patientForAccount(");
const isoMethod = section("  private iso(", "\n  private isUniqueConflict(");
const discoveryStart = "  private presentDiscovery(";
const discoveryAreaStart = "  private discoveryArea(";
const discoveryMethod = src.includes(discoveryStart)
  ? section(discoveryStart, "\n  private async presentOperational(") : "";
const discoveryAreaMethod = src.includes(discoveryAreaStart)
  ? section(discoveryAreaStart, "\n  private presentDiscovery(") : "";

const testRow = {
  id: "synthetic-request-001",
  patientId: "synthetic-patient-id",
  clientRequestId: "private-client-key",
  mode: "GROUND",
  status: "REQUESTED",
  assistance: "STRETCHER",
  companionCount: 2,
  equipment: ["OXYGEN", "MONITORING"],
  scheduledFor: new Date("2031-04-10T11:00:00Z"),
  pickupLatitude: 33.8938, pickupLongitude: 35.5029,
  pickupAddress: "PRIVATE pickup apartment 17",
  destinationLatitude: 33.9022, destinationLongitude: 35.5214,
  destinationAddress: "PRIVATE destination room 201",
  callbackPhone: "+99900000000",
  cancellationReason: "PRIVATE medical note",
  requestedAt: new Date("2031-04-09T10:00:00Z"),
  updatedAt: new Date("2031-04-09T10:00:00Z"),
  assignedProviderId: null,
  etaMinutes: null,
  proprietaryHiddenField: "PRIVATE secret",
};
function build(available = availableMethod) {
  const source = `class Harness {
    constructor(prisma, audit, responder) { this.prisma=prisma; this.audit=audit; this.responder=responder; }
    async requireTransportResponder(accountId) { return this.responder(accountId); }
    ${available}
    ${jobsMethod}
    ${discoveryAreaMethod}
    ${discoveryMethod}
    ${operationalMethod}
    ${withProviderMethod}
    ${presentMethod}
    ${isoMethod}
  }`;
  const compiled = ts.transpileModule(source, {
    fileName: "medical-transport-extracted.ts",
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true,
  });
  const errors = (compiled.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, errors.map((x) => ts.flattenDiagnosticMessageText(x.messageText, " ")).join("\n"));
  return vm.runInNewContext(compiled.outputText + "\nHarness", {
    MedicalTransportEquipmentOptions: ["OXYGEN", "MONITORING", "VENTILATION"],
    Date, Math, Number, String, Array, Set, Object, Promise,
  });
}
function fixture({ rows = [testRow], account = "provider-A", providerId = "provider-A", loaded = null } = {}) {
  const calls = [], entries = [];
  const db = {
    medicalTransportRequest: {
      findMany: async ({ where, select }) => {
        calls.push({ where, select });
        if (where.assignedProviderId) return (loaded ?? rows).filter((row) => row.assignedProviderId === where.assignedProviderId && row.mode === where.mode);
        return rows.filter((row) => row.mode === where.mode && row.status === "REQUESTED" && !row.assignedProviderId);
      },
    },
    patientProfile: { findUnique: async () => ({ id: "synthetic-patient-id", firstName: "PRIVATE", lastName: "Patient", phone: "+99911111111" }) },
    provider: { findUnique: async () => ({ id: providerId, displayName: "Test Provider" }) },
  };
  const audit = { write: async (entry) => { entries.push(entry); } };
  const Service = build();
  const service = new Service(db, audit, async (id) => {
    assert.equal(id, account);
    return { id: providerId, mode: "GROUND", userId: account };
  });
  return { service, calls, entries };
}

test("discovery uses strict allowlist and does not disclose patient, precise locations, callback, or unrecognized fields", async () => {
  const f = fixture();
  const [row] = await f.service.providerAvailable({ accountId: "provider-A" });
  const expected = ["assistance", "companionCount", "destinationArea", "equipment", "id", "mode", "pickupArea", "scheduledFor", "status"];
  assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(row))).sort(), expected);
  const output = JSON.stringify(row);
  for (const secret of ["synthetic-patient-id", "PRIVATE", "+999", "33.8938", "35.5029", "33.9022", "35.5214"]) {
    assert.ok(!output.includes(secret), "preassignment leak: " + secret);
  }
  assert.match(row.pickupArea, /^AREA-[0-9]{2}-[0-9]{3}$/);
  assert.match(row.destinationArea, /^AREA-[0-9]{2}-[0-9]{3}$/);
  assert.equal(f.calls.length, 1);
  assert.ok(f.calls[0].select, "select only required DB fields");
  for (const field of ["patientId", "callbackPhone", "pickupAddress", "destinationAddress", "clientRequestId"]) {
    assert.ok(!Object.hasOwn(f.calls[0].select, field), "do not retrieve " + field);
  }
});
test("unverified position fails closed without falling back to a raw address", async () => {
  const row = { ...testRow, pickupLatitude: null, pickupLongitude: null, destinationLatitude: "not-coordinate" };
  const f = fixture({ rows: [row] });
  const result = await f.service.providerAvailable({ accountId: "provider-A" });
  assert.equal(result[0].pickupArea, null);
  assert.equal(result[0].destinationArea, null);
  assert.ok(!JSON.stringify(result).includes("PRIVATE"));
});
test("broad area cells do not disclose sub-cell coordinate changes", async () => {
  const f = fixture({ rows: [testRow, { ...testRow, id: "synthetic-request-002", pickupLatitude: 33.15, pickupLongitude: 35.85 }] });
  const results = await f.service.providerAvailable({ accountId: "provider-A" });
  assert.equal(results[0].pickupArea, results[1].pickupArea, "2-degree cell must not disclose within-cell precision");
});
test("preassignment mode filter and no assigned requests are preserved", async () => {
  const f = fixture({ rows: [testRow, { ...testRow, id: "assigned", assignedProviderId: "provider-A" }, { ...testRow, id: "air", mode: "AIR" }] });
  const available = await f.service.providerAvailable({ accountId: "provider-A" });
  assert.equal(available.length, 1);
  assert.equal(available[0].id, testRow.id);
  assert.equal(f.calls[0].where.mode, "GROUND");
  assert.equal(f.calls[0].where.assignedProviderId, null);
});
test("assigned provider has full necessary logistics with a minimal audit record; another provider has zero jobs", async () => {
  const assignedRow = { ...testRow, status: "ASSIGNED", assignedProviderId: "provider-A" };
  const a = fixture({ rows: [assignedRow], account: "account-A", providerId: "provider-A" });
  const [detail] = await a.service.providerJobs({ accountId: "account-A" });
  assert.equal(detail.pickupAddress, testRow.pickupAddress);
  assert.equal(detail.patient.firstName, "PRIVATE");
  assert.equal(detail.callbackPhone, testRow.callbackPhone);
  assert.equal(a.entries.length, 1);
  assert.equal(a.entries[0].action, "MEDICAL_TRANSPORT_ASSIGNED_DETAILS_VIEWED");
  assert.ok(!JSON.stringify(a.entries).includes(testRow.pickupAddress));
  const b = fixture({ rows: [assignedRow], account: "account-B", providerId: "provider-B" });
  assert.equal((await b.service.providerJobs({ accountId: "account-B" })).length, 0);
});
test("mutation: replacing discovery projection with operational projection recreates patient and location leak", async () => {
  const mutation = availableMethod.replace("this.presentDiscovery(row)", "this.presentOperational(row)");
  assert.notEqual(mutation, availableMethod, "mutation target must exist after patch");
  const Service = build(mutation);
  const f = fixture();
  const mutated = new Service(f.service.prisma, f.service.audit, f.service.responder);
  const result = await mutated.providerAvailable({ accountId: "provider-A" });
  const serialized = JSON.stringify(await Promise.all(result));
  assert.ok(serialized.includes("PRIVATE"), "negative control must reproduce original disclosure");
});
test("mobile available card uses only coarse-area fields and no patient identity", () => {
  const dart = readFileSync(new URL("../../../packages/mobile_core/lib/transport_workspace.dart", import.meta.url), "utf8");
  const availableCard = dart.slice(dart.indexOf("  Widget _availableCard("), dart.indexOf("  Widget _jobCard("));
  assert.match(availableCard, /_requestSummary\(request, discovery: true\)/);
  const summary = dart.slice(dart.indexOf("  Widget _requestSummary("), dart.indexOf("  String _equipmentText("));
  assert.match(summary, /pickupArea/);
  assert.match(summary, /destinationArea/);
  assert.match(summary, /if \(!emergency && !discovery\)/);
  assert.match(summary, /final patient = discovery \?/);
  assert.ok(!availableCard.includes("patient['firstName']"));
});

test("two same-mode providers race to accept: only winner receives assigned detail, loser receives conflict", async () => {
  // Source-extracted real providerAccept/assignProvider with transaction-local
  // compare-and-set semantics and an in-memory, serializable synthetic fixture.
  const accept = section("  async providerAccept(", "\n  async providerJobs(");
  const assign = section("  private async assignProvider(", "\n  private async patientEnvelope(");
  const code = `class AcceptHarness {
    constructor(prisma, audit) { this.prisma = prisma; this.audit = audit; this.notifications = {}; }
    async requireTransportResponder(accountId) { return { id: accountId, userId: accountId, mode: "GROUND" }; }
    optionalEta() { return undefined; }
    isSerializationConflict() { return false; }
    familyForMode(mode) { return mode === "AIR" ? "MEDICAL_TRANSPORT_AIR" : "MEDICAL_TRANSPORT_GROUND"; }
    async notifyPatientById() {}
    async notifyAccount() {}
    async operationalEnvelope(requestId) { return { id: requestId, patient: { firstName: "PRIVATE" }, pickupAddress: "PRIVATE ADDRESS" }; }
    ${accept}
    ${assign}
  }`;
  const compiled = ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true,
  });
  assert.equal((compiled.diagnostics ?? []).filter((x) => x.category === ts.DiagnosticCategory.Error).length, 0);
  class ConflictException extends Error {}
  class NotFoundException extends Error {}
  const Harness = vm.runInNewContext(compiled.outputText + "\nAcceptHarness", {
    ConflictException, NotFoundException, Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } }, Date, Promise, Math, String, Number, Set, Array,
    jsonStringArray: (value) => Array.isArray(value) ? value : [],
    missingCurrentCredentialTypes: (required, credentials) => required.filter((code) => !credentials.some((credential) => credential.type === code)),
  });
  let state = { ...testRow };
  const audit = [];
  const events = [];
  const tx = {
    provider: {
      findUnique: async ({ where }) => ({
        id: where.id, class: "OTHER_PROVIDER", status: "ACTIVE", user: { status: "ACTIVE" }, credentials: [],
        otherProviderProfile: { category: { active: true, family: "MEDICAL_TRANSPORT_GROUND", requiredCredentialTypes: [] } },
      }),
    },
    transportUnit: {
      findMany: async ({ where }) => where.mode === "GROUND" && where.active === true
        ? [{ capabilities: ["STRETCHER", "OXYGEN", "MONITORING"] }] : [],
    },
    medicalTransportRequest: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ where, data }) => {
        if (where.status !== state.status || where.assignedProviderId !== state.assignedProviderId || where.id !== state.id) return { count: 0 };
        state = { ...state, ...data };
        return { count: 1 };
      },
      findUniqueOrThrow: async () => ({ ...state }),
      update: async ({ data }) => { state = { ...state, ...data }; return { ...state }; },
    },
    medicalTransportEvent: { create: async ({ data }) => { events.push(data); } },
  };
  const prisma = {
    medicalTransportRequest: { findUnique: async () => ({ ...state }) },
    $transaction: async (fn) => fn(tx),
  };
  const service = new Harness(prisma, { write: async (entry) => audit.push(entry) });
  const [first, second] = await Promise.allSettled([
    service.providerAccept({ accountId: "provider-A" }, state.id),
    service.providerAccept({ accountId: "provider-B" }, state.id),
  ]);
  const ok = [first, second].filter((x) => x.status === "fulfilled");
  const denied = [first, second].filter((x) => x.status === "rejected");
  assert.equal(ok.length, 1);
  assert.equal(denied.length, 1);
  assert.ok(denied[0].reason instanceof ConflictException);
  assert.ok(!String(denied[0].reason).includes("PRIVATE"));
  assert.equal(state.status, "ASSIGNED");
  assert.equal(events.length, 1);
  assert.equal(audit.filter((x) => x.action === "MEDICAL_TRANSPORT_ASSIGNED").length, 1);
  assert.ok(JSON.stringify(ok[0].value).includes("PRIVATE ADDRESS"), "winner receives operational details");
});

test("four-locale discovery wording exists and client can render missing broad zone without raw address", () => {
  const translations = readFileSync(new URL("../../../packages/mobile_core/lib/transport_localization.dart", import.meta.url), "utf8");
  for (const lang of ["en", "es", "fr", "ar"]) {
    const part = translations.split("CarePointLocale." + lang + ": {")[1]?.split("\n  },")[0];
    assert.ok(part && part.includes("'areaUnavailable'"), lang + " missing safe fallback");
    assert.ok(part.includes("'assistance'"), lang + " missing assistance");
  }
  const dart = readFileSync(new URL("../../../packages/mobile_core/lib/transport_workspace.dart", import.meta.url), "utf8");
  assert.match(dart, /request\['pickupArea'\] \?\? transportText\(widget\.locale, 'areaUnavailable'\)/);
  assert.match(dart, /request\['destinationArea'\] \?\? transportText\(widget\.locale, 'areaUnavailable'\)/);
});

test("A1 discovery and self-accept reject inactive or uncredentialed responders BEFORE reading requests", async () => {
  const method = section("  private async requireTransportResponder(", "\n  private async requireEligibleProviderById(");
  assert.match(method, /provider\.user\?\.status !== "ACTIVE"/);
  assert.match(method, /category\?\.active !== true/);
  assert.match(method, /missingCurrentCredentialTypes\(required, verified\)/);
  const script = `class ResponderHarness {
    constructor(prisma) { this.prisma = prisma; }
    ${method}
  }`;
  const compiled = ts.transpileModule(script, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true,
  });
  assert.equal((compiled.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error).length, 0);
  class ForbiddenException extends Error {}
  const Service = vm.runInNewContext(compiled.outputText + "\nResponderHarness", {
    ForbiddenException,
    jsonStringArray: (items) => Array.isArray(items) ? items : [],
    missingCurrentCredentialTypes: (required, verified) =>
      required.filter((code) => !verified.some((cred) =>
        cred.type === code && Date.parse(cred.expiresAt) > Date.now())),
    Date, Promise,
  });
  const valid = {
    id: "provider-A", class: "OTHER_PROVIDER", status: "ACTIVE", user: { status: "ACTIVE" },
    credentials: [{type: "LICENCE", status: "VALID", expiresAt: "2099-01-01T00:00:00Z"}],
    otherProviderProfile: { category: { family: "MEDICAL_TRANSPORT_GROUND", active: true, requiredCredentialTypes: ["LICENCE"] } },
  };
  for (const [label, changes, permitted] of [
    ["eligible GROUND", {}, true],
    ["eligible AIR", { otherProviderProfile: { category: { family: "MEDICAL_TRANSPORT_AIR", active: true, requiredCredentialTypes: ["LICENCE"] } } }, true],
    ["suspended account", { user: {status: "SUSPENDED"} }, false],
    ["inactive provider", { status: "SUSPENDED" }, false],
    ["inactive category", { otherProviderProfile: { category: { family: "MEDICAL_TRANSPORT_GROUND", active: false, requiredCredentialTypes: ["LICENCE"] } } }, false],
    ["wrong provider class", { class: "DOCTOR" }, false],
    ["unlicensed provider", { credentials: [] }, false],
    ["expired licence", { credentials: [{type:"LICENCE",status:"VALID",expiresAt:"2020-01-01T00:00:00Z"}] }, false],
    ["invalid licence", { credentials: [{type:"LICENCE",status:"REJECTED",expiresAt:"2099-01-01T00:00:00Z"}] }, false],
  ]) {
    const seen = [];
    const row = {...valid, ...changes};
    const service = new Service({
      provider: { findUnique: async ({where,include}) => {
        seen.push({where,include});
        return row;
      }},
      medicalTransportRequest: { findMany: async () => { throw Error("patient request must not be read on eligibility denial"); } },
    });
    if (permitted) {
      const result = await service.requireTransportResponder("account-A");
      assert.equal(result.mode, label === "eligible AIR" ? "AIR" : "GROUND");
    } else {
      await assert.rejects(service.requireTransportResponder("account-A"), ForbiddenException, label);
    }
    assert.equal(seen.length, 1, label);
    assert.equal(seen[0].where.userId, "account-A");
    assert.equal(seen[0].include.user.select.status, true);
    assert.equal(seen[0].include.credentials, true);
  }
});
