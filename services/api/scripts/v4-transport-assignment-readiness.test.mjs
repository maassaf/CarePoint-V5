// Synthetic RED-first execution of the actual TS assignment methods.
// Neither Nest, PostgreSQL, SMS, clinical data nor a transport provider is used.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const source = readFileSync(new URL("../src/modules/transport/transport.module.ts", import.meta.url), "utf8");
function get(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a>=0 && b>a, "method boundary missing: " +start);
  return source.slice(a,b).trim();
}
const assign = get("  private async assignProvider(", "\n  private async patientEnvelope(");
const helperMarker = "  private async assertAssignableCapacity(";
const helper = source.includes(helperMarker) ? get(helperMarker, "\n  private async patientEnvelope(") : "";
class ConflictException extends Error {}
class NotFoundException extends Error {}
const providerFixture = (overrides={}) => ({
  id: "provider-A", userId: "account-A", class: "OTHER_PROVIDER", status: "ACTIVE",
  user: { status: "ACTIVE" }, credentials: [],
  otherProviderProfile: { category: { family: "MEDICAL_TRANSPORT_GROUND", active: true, requiredCredentialTypes: [] } },
  ...overrides,
});
const originalRequest = {
  id: "synthetic-request-1", patientId: "synthetic-patient", status: "REQUESTED",
  assignedProviderId: null, mode: "GROUND", assistance: "STRETCHER",
  equipment: ["OXYGEN", "MONITORING"], scheduledFor: new Date("2031-05-09T16:00:00Z")
};
function build({ provider = providerFixture(), units = [{ capabilities: ["STRETCHER","OXYGEN","MONITORING"] }], request = originalRequest } = {}) {
  let current = { ...request }, writes = 0;
  const audit = [], events = [];
  const tx = {
    provider: { findUnique: async ({where}) => where.id===provider.id ? provider : null },
    transportUnit: { findMany: async ({where}) =>
      (provider?.id===where.providerId && where.mode===current.mode && where.active === true) ? units : [] },
    medicalTransportRequest: {
      findUnique: async ({where})=>where.id===current.id?{...current}:null,
      update: async ({data})=>{writes++;current={...current,...data};return {...current}},
      updateMany: async ({where,data})=>{
        if (where.id!==current.id || current.status !== where.status || current.assignedProviderId !== where.assignedProviderId) return {count:0};
        writes++;current={...current,...data};return {count:1};
      },
      findUniqueOrThrow: async ()=>({...current}),
    },
    medicalTransportEvent:{create:async ({data})=>{events.push(data)}},
  };
  const prisma={$transaction:async (fn)=>fn(tx)};
  const script = `class Harness {
      constructor(prisma,audit) { this.prisma=prisma; this.audit=audit; }
      isSerializationConflict(){return false;}
      familyForMode(mode){return mode==="AIR"?"MEDICAL_TRANSPORT_AIR":"MEDICAL_TRANSPORT_GROUND";}
      async notifyPatientById(){}
      async notifyAccount(){}
      async operationalEnvelope(requestId){return {id:requestId, status:"ASSIGNED"};}
      ${assign}
      ${helper}
    } exports.Harness=Harness;`;
  const compiled=ts.transpileModule(script,{fileName:"transport-assign-harness.ts",reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const errors=(compiled.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
  assert.equal(errors.length,0,errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText," ")).join(", "));
  const context={
    exports:{},Date,Math,Number,Set,Array,String,Promise,
    ConflictException,NotFoundException,
    Prisma:{TransactionIsolationLevel:{Serializable:"Serializable"}},
    jsonStringArray:(value)=>Array.isArray(value)?value:[],
    missingCurrentCredentialTypes:(required,verified)=>{
      const actual=new Set(verified.map(x=>x.type?.trim()?.toLowerCase()));
      return required.filter(x=>!actual.has(String(x).toLowerCase()));
    },
  };
  const ctor=vm.runInNewContext(compiled.outputText+"\nexports.Harness",context);
  const service=new ctor(prisma,{write:async x=>audit.push(x)});
  return { call:()=>service.assignProvider({accountId:"operator-A"},current.id,{id:provider?.id??"provider-A",userId:"account-A",mode:"GROUND"},undefined,"OPERATIONS"),
    state:()=>({...current}),get writes(){return writes},audit,events };
}
test("authoritative readiness is invoked within the write transaction before any assignment", () => {
  assert.match(assign,/await this\.assertAssignableCapacity\(tx, current, provider\)/);
  assert.ok(assign.indexOf("await this.assertAssignableCapacity(tx, current, provider)") < assign.indexOf("tx.medicalTransportRequest.updateMany"));
  assert.ok(helper.includes("tx.provider.findUnique("),"readiness must re-fetch provider in same transaction");
  assert.ok(helper.includes("tx.transportUnit.findMany("),"readiness must query actual current fleet");
});
test("active credential-compliant provider with a compatible unit can assign",async()=>{
  const f=build();await f.call();
  assert.equal(f.state().assignedProviderId,"provider-A");
  assert.equal(f.writes,1);
  assert.equal(f.audit.filter(x=>x.action==="MEDICAL_TRANSPORT_ASSIGNED").length,1);
});
for(const [reason, provider] of [
  ["suspended provider", providerFixture({status:"SUSPENDED"})],
  ["disabled user", providerFixture({user:{status:"DISABLED"}})],
  ["inactive category", providerFixture({otherProviderProfile:{category:{family:"MEDICAL_TRANSPORT_GROUND",active:false,requiredCredentialTypes:[]}}})],
  ["wrong transport family", providerFixture({otherProviderProfile:{category:{family:"MEDICAL_TRANSPORT_AIR",active:true,requiredCredentialTypes:[]}}})],
]) {
  test("fresh assignment rejects "+reason+" without side effects",async()=>{
    const f=build({provider}); await assert.rejects(f.call(),ConflictException);
    assert.equal(f.writes,0);assert.equal(f.events.length,0);assert.equal(f.audit.length,0);
  });
}
test("expired or missing required credential rejects before assignment",async()=>{
  for(const credentials of [[],[{type:"vehicle-operator",status:"EXPIRED"}]]) {
    const p=providerFixture({credentials,otherProviderProfile:{category:{family:"MEDICAL_TRANSPORT_GROUND",active:true,requiredCredentialTypes:["vehicle-operator"]}}});
    const f=build({provider:p}); await assert.rejects(f.call(),ConflictException);
    assert.equal(f.writes,0);
  }
});
test("missing, inactive, under-equipped fleet cannot accept a stretcher job",async()=>{
  for(const units of [[],[{capabilities:[]}],[{capabilities:["OXYGEN","MONITORING"]}],[{capabilities:["STRETCHER","OXYGEN"]}]]) {
    const f=build({units});await assert.rejects(f.call(),ConflictException);
    assert.equal(f.writes,0);assert.equal(f.audit.length,0);
  }
});
test("late incompatible readiness never publishes assigned-patient operational details",async()=>{
  const f=build({units:[{capabilities:["OXYGEN"]}]});
  const outcome=await Promise.allSettled([f.call()]);
  assert.equal(outcome[0].status,"rejected");
  assert.equal(f.state().status,"REQUESTED");
  assert.equal(f.state().assignedProviderId,null);
});
test("mutating away the required readiness call must fail source gate",()=>{
  const mutated=assign.replace("await this.assertAssignableCapacity(tx, current, provider);","");
  assert.notEqual(mutated,assign);
  assert.doesNotMatch(mutated,/await this\.assertAssignableCapacity\(tx, current, provider\)/);
});
