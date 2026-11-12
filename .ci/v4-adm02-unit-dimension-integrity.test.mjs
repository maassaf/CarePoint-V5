import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const service = readFileSync(new URL("../services/api/src/modules/observation/observation.service.ts", import.meta.url), "utf8");
class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const Prisma = { TransactionIsolationLevel: { Serializable: "Serializable" } };

function updateMethod(src) {
  const a = src.indexOf("  async updateUnit(");
  const b = src.indexOf("  async setUnitActive(", a);
  assert.ok(a > 0 && b > a, "real updateUnit boundary must exist");
  return src.slice(a, b);
}

function instance(store, src = service) {
  const code = `class GuardTest {
    constructor(prisma) {this.prisma=prisma;}
    dimension(value){if(typeof value!=="string"||!value)throw new BadRequestException("dimension");return value;}
    labels(value){if(!value||typeof value.en!=="string")throw new BadRequestException("labels");return value;}
    ${updateMethod(src)}
  };module.exports = GuardTest;`;
  const output = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }, reportDiagnostics: true });
  assert.equal((output.diagnostics || []).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
  const module = {exports:null};
  new Function("module","Prisma","BadRequestException","ConflictException","NotFoundException","normalizeUnitCode",output.outputText)(module,Prisma,BadRequestException,ConflictException,NotFoundException, x=>x,);
  return new module.exports(store);
}
function fixture({ dimension="mass",versions=[],conversions=0 }={}) {
  const state={unit:{code:"KG",dimension,active:true,labels:{en:"Kilogram"}}, versions, conversions, writes:0, tx:0, isolation:[], reads:0};
  const db={
    measurementUnit:{
      findUnique:async()=>{state.reads++;return state.unit;},
      update:async({data})=>{state.writes++;state.unit={...state.unit,...data};return state.unit;},
    },
    unitConversion:{count:async()=>state.conversions},
    observationTypeVersion:{findMany:async()=>state.versions},
  };
  const prisma={...db,$transaction:async(fn,opts)=>{state.tx++;state.isolation.push(opts?.isolationLevel);return fn(db);}};
  return { state, subject:instance(prisma) };
}

for(const [label,version] of [
  ["ACTIVE canonical",{status:"ACTIVE",canonicalUnitCode:"KG",allowedUnitCodes:["LB"]}],
  ["DRAFT allowed",{status:"DRAFT",canonicalUnitCode:"LB",allowedUnitCodes:["KG"]}],
  ["RETIRED historical allowed",{status:"RETIRED",canonicalUnitCode:"LB",allowedUnitCodes:["KG"]}],
]) {
  test(`ADM-02 dimension change of referenced unit denied atomically: ${label}`,async()=>{
    const {state,subject}=fixture({versions:[version]});
    await assert.rejects(subject.updateUnit({},"KG",{dimension:"temperature",labels:{en:"Invalid"}}),ConflictException);
    assert.equal(state.writes,0,"no partial metadata write");
    assert.equal(state.unit.dimension,"mass");
    assert.equal(state.unit.labels.en,"Kilogram");
  });
}

test("ADM-02 referenced unit still allows labels-only metadata update",async()=>{
  const {state,subject}=fixture({versions:[{status:"ACTIVE",canonicalUnitCode:"KG",allowedUnitCodes:["KG"]}]});
  const result=await subject.updateUnit({},"KG",{labels:{en:"New label"}});
  assert.equal(result.dimension,"mass");assert.equal(result.labels.en,"New label");assert.equal(state.writes,1);
});

test("ADM-02 dimension can change before reference or conversion exists",async()=>{
  const {state,subject}=fixture();const result=await subject.updateUnit({},"KG",{dimension:"temperature"});
  assert.equal(result.dimension,"temperature");assert.equal(state.writes,1);
});

test("ADM-02 existing conversion guard still blocks dimension mutation",async()=>{
  const {state,subject}=fixture({conversions:1});
  await assert.rejects(subject.updateUnit({},"KG",{dimension:"temperature"}),ConflictException);
  assert.equal(state.writes,0);
});

test("ADM-02 dimension and metadata changes must be serializable with clinical version activation",()=>{
  const body=updateMethod(service);
  assert.match(body,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
  assert.match(body,/tx\.measurementUnit\.findUnique\(/);
  assert.match(body,/tx\.unitConversion\.count\(/);
  assert.match(body,/tx\.observationTypeVersion\.findMany\(/);
  assert.match(body,/tx\.measurementUnit\.update\(/);
  assert.match(body,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
});

for (const [label,from,to] of [
  ["version check removed","tx.observationTypeVersion.findMany","this.prisma.observationTypeVersion.findMany"],
  ["unit write escapes transaction","tx.measurementUnit.update","this.prisma.measurementUnit.update"],
  ["version scope restricted to ACTIVE",'select: { canonicalUnitCode: true, allowedUnitCodes: true }','where: { status: "ACTIVE" }, select: { canonicalUnitCode: true, allowedUnitCodes: true }'],
]) {
  test(`ADM-02 detects unsafe mutation: ${label}`,()=>{
    const original=updateMethod(service);
    assert.ok(original.includes(from),`missing mutation marker: ${label}`);
    const mutated=original.replace(from,to);
    assert.notEqual(mutated,original);
    const modified=service.replace(original,mutated);
    const body=updateMethod(modified);
    assert.throws(() => {
      assert.match(body,/tx\.observationTypeVersion\.findMany\(/);
      assert.match(body,/tx\.measurementUnit\.update\(/);
      assert.doesNotMatch(body,/where: \{ status: "ACTIVE" \}/);
    });
  });
}
