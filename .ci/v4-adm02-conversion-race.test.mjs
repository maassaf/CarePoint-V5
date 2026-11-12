import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require=createRequire(import.meta.url);
const ts=require("typescript");
const source=readFileSync(new URL("../services/api/src/modules/observation/observation.service.ts",import.meta.url),"utf8");
class BadRequestException extends Error {}
class ConflictException extends Error {}
const Prisma={TransactionIsolationLevel:{Serializable:"Serializable"}};
function method(src=source){const a=src.indexOf("  async createConversion(");const b=src.indexOf("  async createMetric(",a);assert.ok(a>=0&&b>a);return src.slice(a,b)}
function service(prisma){
 const body=`class S { constructor(prisma){this.prisma=prisma;} finite(v){if(typeof v!=="number"||!Number.isFinite(v))throw new BadRequestException("finite");return v;}\n${method()}};module.exports=S;`;
 const transpiled=ts.transpileModule(body,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal((transpiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
 const m={exports:null};new Function("module","Prisma","BadRequestException","ConflictException","normalizeUnitCode",transpiled.outputText)(m,Prisma,BadRequestException,ConflictException,x=>x);return new m.exports(prisma);
}
function fixture({race=false,mismatch=false,inactive=false,serializationFailures=0}={}){
 const state={units:{KG:{code:"KG",dimension:"mass",active:!inactive},LB:{code:"LB",dimension:mismatch?"temperature":"mass",active:true}},conversions:[],version:0,tx:0,failures:serializationFailures};
 let signalReady,signalContinue;
 const ready=new Promise(resolve=>signalReady=resolve);
 const resume=new Promise(resolve=>signalContinue=resolve);
 let holdOnce=race;
 function create(data,transactionPending){
   if(holdOnce){holdOnce=false;signalReady();return resume.then(()=>{if(transactionPending){transactionPending.push(data);return data;}state.conversions.push(data);return data;});}
   if(transactionPending){transactionPending.push(data);return Promise.resolve(data);}
   state.conversions.push(data);return Promise.resolve(data);
 }
 const readonly={measurementUnit:{findUnique:async ({where})=>structuredClone(state.units[where.code]||null)},
   unitConversion:{findFirst:async()=>state.conversions.at(-1)||null,create:({data})=>create(data,null)}};
 const prisma={...readonly,$transaction:async(fn,options)=>{
   state.tx++;
   assert.equal(options?.isolationLevel,"Serializable");
   const start=state.version,pending=[];
   const tx={measurementUnit:readonly.measurementUnit,
     unitConversion:{findFirst:readonly.unitConversion.findFirst,create:({data})=>create(data,pending)}};
   const result=await fn(tx);
   if(start!==state.version || state.failures-->0)throw Object.assign(new Error("serialization conflict"),{code:"P2034"});
   state.conversions.push(...pending);
   return result;
 }};
 return {state,subject:service(prisma),ready,release:()=>signalContinue(),commitDimensionChange:()=>{state.units.KG.dimension="temperature";state.version++;}};
}
const request={fromUnitCode:"KG",toUnitCode:"LB",multiplier:2,offset:0};

test("ADM-02 conversion create and validation are one serializable transaction",()=>{
 const body=method();
 assert.match(body,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
 assert.match(body,/tx\.measurementUnit\.findUnique\(/);
 assert.match(body,/tx\.unitConversion\.findFirst\(/);
 assert.match(body,/tx\.unitConversion\.create\(/);
 assert.match(body,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
});

test("ADM-02 conversion cannot commit stale dimension after a competing unit edit",async()=>{
 const {state,subject,ready,release,commitDimensionChange}=fixture({race:true});
 const pending=subject.createConversion({},request);
 const timer=new Promise((_,reject)=>setTimeout(()=>reject(new Error("test gate timeout")),3000));
 await Promise.race([ready,timer]);
 commitDimensionChange();
 release();
 await assert.rejects(pending, error => error instanceof BadRequestException || error instanceof ConflictException);
 assert.equal(state.conversions.length,0,"a stale conversion must not be persisted");
});

test("ADM-02 normal valid conversion remains supported",async()=>{
 const {state,subject}=fixture();const item=await subject.createConversion({},request);
 assert.equal(item.dimension,"mass");assert.equal(item.version,1);
 assert.equal(state.conversions.length,1);
});

test("ADM-02 dimension mismatch and inactive units fail before create",async()=>{
 for(const setup of [{mismatch:true},{inactive:true}]){
  const {state,subject}=fixture(setup);
  await assert.rejects(subject.createConversion({},request),BadRequestException);
  assert.equal(state.conversions.length,0);
 }
});

test("ADM-02 transient PostgreSQL serializability errors retry with new version",async()=>{
 const {state,subject}=fixture({serializationFailures:1});
 await subject.createConversion({},request);
 assert.equal(state.tx,2);assert.equal(state.conversions.length,1);
});

for(const [name,from,to] of [
 ["transaction removed","this.prisma.$transaction(async (tx) => {","this.prisma.$transaction(async () => {"],
 ["unit reads outside transaction","tx.measurementUnit.findUnique","this.prisma.measurementUnit.findUnique"],
 ["create outside transaction","tx.unitConversion.create","this.prisma.unitConversion.create"],
]) {
 test(`ADM-02 deny source mutation: ${name}`,()=>{
  const body=method();assert.ok(body.includes(from));const changed=body.replace(from,to);
  assert.notEqual(changed,body);
  assert.throws(()=>{
    assert.match(changed,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
    assert.match(changed,/tx\.measurementUnit\.findUnique\(/);
    assert.match(changed,/tx\.unitConversion\.create\(/);
    assert.doesNotMatch(changed,/this\.prisma\.measurementUnit\.findUnique\(/);
    assert.doesNotMatch(changed,/this\.prisma\.unitConversion\.create\(/);
  });
 });
}
