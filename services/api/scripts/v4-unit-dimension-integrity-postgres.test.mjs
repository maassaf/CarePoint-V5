// Isolated clinical master data integrity proof. Uses real PostgreSQL 16 and
// unmodified transpiled method bodies; no staging DB, HTTP, or clinical UAT.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const ts=require("typescript");
const { Prisma, PrismaClient }=require("@prisma/client");
const url=new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
const local=["127.0.0.1","localhost"].includes(url.hostname) &&
  url.username==="cpv4_unit_dim" && url.pathname==="/cpv4_unit_dimension_synthetic" &&
  Boolean(url.port) && url.port!=="5432";
const ci=process.env.CI==="true" &&
  process.env.CAREPOINT_RICH_TEST_DATA_CONFIRM==="RESET_AND_CREATE_RICH_SYNTHETIC_DATA" &&
  ["postgres","127.0.0.1","localhost"].includes(url.hostname) &&
  url.username==="carepoint_v4_ci" && url.pathname==="/carepoint_v4_ci_test" && url.port==="5432";
if(process.env.CAREPOINT_V4_UNIT_DIMENSION_TEST!=="DISPOSABLE_SYNTHETIC_ONLY" || !(local||ci))
  throw new Error("V4 unit dimension probe requires an explicitly confirmed disposable synthetic database");

class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const source=readFileSync(new URL("../src/modules/observation/observation.service.ts",import.meta.url),"utf8");
function methodBetween(name,next){const a=source.indexOf(`  async ${name}(`);const b=source.indexOf(`  async ${next}(`,a);assert.ok(a>=0&&b>a);return source.slice(a,b)}
const method=methodBetween("updateUnit","setUnitActive")+methodBetween("createConversion","createMetric")+methodBetween("activateMetricVersion","patientCatalog");
const output=ts.transpileModule(`class S {
constructor(prisma){this.prisma=prisma;this.audit={writeClinicalInTransaction:async()=>{}};}
dimension(v){if(typeof v!=="string"||!v)throw new BadRequestException("dimension");return v;}
labels(v){if(!v||typeof v.en!=="string")throw new BadRequestException("labels");return v;}
positiveInteger(v){return v;}
finite(v){if(typeof v!=="number"||!Number.isFinite(v))throw new BadRequestException("finite");return v;}
${method}}
module.exports=S;`,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal((output.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
const exportModule={exports:null};
new Function("module","Prisma","BadRequestException","ConflictException","NotFoundException","normalizeUnitCode",output.outputText)(
  exportModule,Prisma,BadRequestException,ConflictException,NotFoundException,
  code=>{if(typeof code!=="string"||!/^[A-Z0-9_]+$/.test(code))throw new BadRequestException("unit code");return code;});
const prisma=new PrismaClient({datasources:{db:{url:process.env.DATABASE_URL}}});
const subject=new exportModule.exports(prisma);
const actor={accountId:"synthetic-only-v4-clinical-dimension"};
let pass=0;
async function unit(code){return prisma.measurementUnit.create({data:{code,dimension:"mass",labels:{en:"Synthetic test mass"}}});}
async function metric(code){return prisma.observationType.create({data:{code,category:"synthetic",labels:{en:"Synthetic test metric"}}});}
async function version(metricId,canonicalUnitCode,allowedUnitCodes,status){return prisma.observationTypeVersion.create({data:{observationTypeId:metricId,version:1,status,canonicalUnitCode,allowedUnitCodes}})}
async function caseRef(i,status,canonical=true){
  const u=`V4UD_${i}_KG`,other=`V4UD_${i}_LB`,m=`V4UD_METRIC_${i}`;
  await unit(u);await unit(other); const type=await metric(m);
  await version(type.id,canonical?u:other,canonical?[u,other]:[other,u],status);
  try {
    await assert.rejects(subject.updateUnit(actor,u,{dimension:"temperature",labels:{en:"Unwanted mutation"}}),ConflictException);
    const stored=await prisma.measurementUnit.findUniqueOrThrow({where:{code:u}});
    assert.equal(stored.dimension,"mass");assert.equal(stored.labels.en,"Synthetic test mass");
    const changed=await subject.updateUnit(actor,u,{labels:{en:"Valid relabel"}});
    assert.equal(changed.dimension,"mass");assert.equal(changed.labels.en,"Valid relabel");
    pass++;
  } finally {
    await prisma.observationType.delete({where:{id:type.id}});
    await prisma.measurementUnit.deleteMany({where:{code:{in:[u,other]}}});
  }
}
async function caseUnreferenced(i){
 const code=`V4UD_FREE_${i}`;await unit(code);
 try{const result=await subject.updateUnit(actor,code,{dimension:"temperature"});assert.equal(result.dimension,"temperature");pass++}
 finally{await prisma.measurementUnit.delete({where:{code}})}
}
async function caseConversion(i){
 const sourceCode=`V4UD_CONV_${i}`,destCode=`V4UD_TO_${i}`;await unit(sourceCode);await unit(destCode);
 const conversion=await prisma.unitConversion.create({data:{dimension:"mass",fromUnitCode:sourceCode,toUnitCode:destCode,multiplier:1,version:1}});
 try {await assert.rejects(subject.updateUnit(actor,sourceCode,{dimension:"temperature"}),ConflictException);const saved=await prisma.measurementUnit.findUniqueOrThrow({where:{code:sourceCode}});assert.equal(saved.dimension,"mass");pass++;}
 finally{await prisma.unitConversion.delete({where:{id:conversion.id}});await prisma.measurementUnit.deleteMany({where:{code:{in:[sourceCode,destCode]}}})}
}
// Reproduces an actual cross-operation serialization interleaving: the
// conversion transaction reads both units, pauses at insert, then the
// metadata transaction commits a change to the source unit's dimension.
// After resumption, the conversion must retry/re-read and never persist a
// converter whose stored dimension differs from either referenced unit.
async function conversionRace(i) {
 const from=`V4UD_RCONV_${i}`,to=`V4UD_RTO_${i}`;
 await unit(from);await unit(to);
 let unblock,signal;
 const ready=new Promise(resolve=>signal=resolve);
 const release=new Promise(resolve=>unblock=resolve);
 let hold=true;
 const gated={ $transaction:(callback,opts)=>prisma.$transaction(async(tx)=>{
   const transactional=new Proxy(tx,{get(target,key){
     if(key!=="unitConversion") return target[key];
     const original=target.unitConversion;
     return new Proxy(original,{get(delegate,operation){
       if(operation!=="create") return delegate[operation];
       return async(args)=>{
         if(hold && args?.data?.fromUnitCode===from){hold=false;signal();await release;}
         return original.create(args);
       };
     }});
   }});
   return callback(transactional);
 },opts)};
 const guarded=new exportModule.exports(gated);
 try {
  const conversion=guarded.createConversion(actor,{fromUnitCode:from,toUnitCode:to,multiplier:2});
  await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error("conversion race gate timeout")),10000))]);
  const altered=await subject.updateUnit(actor,from,{dimension:"temperature"});
  assert.equal(altered.dimension,"temperature");
  unblock();
  await assert.rejects(conversion,BadRequestException);
  assert.equal(await prisma.unitConversion.count({where:{fromUnitCode:from,toUnitCode:to}}),0);
  pass++;
 } finally {
  unblock?.();
  await prisma.unitConversion.deleteMany({where:{fromUnitCode:from}});
  await prisma.measurementUnit.deleteMany({where:{code:{in:[from,to]}}});
 }
}

async function race(i){
 const code=`V4UD_RACE_${i}`,met=`V4UD_RACE_MET_${i}`;await unit(code);const type=await metric(met);await version(type.id,code,[code],"DRAFT");
 try{
  const results=await Promise.allSettled([
   subject.updateUnit(actor,code,{dimension:"temperature"}),
   subject.activateMetricVersion(actor,type.id,1)
  ]);
  assert.equal(results[0].status,"rejected");assert.equal(results[1].status,"fulfilled");
  const saved=await prisma.measurementUnit.findUniqueOrThrow({where:{code}});
  const active=await prisma.observationTypeVersion.findUniqueOrThrow({where:{observationTypeId_version:{observationTypeId:type.id,version:1}}});
  assert.ok(saved.dimension==="mass" && active.status==="ACTIVE");pass++;
 } finally {await prisma.observationType.delete({where:{id:type.id}});await prisma.measurementUnit.delete({where:{code}})}
}
try {
 await caseRef(1,"ACTIVE",true);
 await caseRef(2,"DRAFT",false);
 await caseRef(3,"RETIRED",false);
 await caseUnreferenced(4);
 await caseConversion(5);
 await conversionRace(10);
 for(let i=6;i<10;i++)await race(i);
 const counts=await Promise.all([
  prisma.measurementUnit.count({where:{code:{startsWith:"V4UD_"}}}),
  prisma.observationType.count({where:{code:{startsWith:"V4UD_"}}}),
 ]);
 assert.deepEqual(counts,[0,0],"all synthetic master records must be cleaned");
 console.log(`V4_UNIT_DIMENSION_PG_PASS cases=${pass} schema=132-migrations syntheticOnly=true actualTSMethod=true clinicalUAT=false`);
} finally {await prisma.$disconnect()}
