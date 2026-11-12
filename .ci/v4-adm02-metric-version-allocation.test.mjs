import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const source=readFileSync(new URL('../services/api/src/modules/observation/observation.service.ts',import.meta.url),'utf8');
class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const Prisma={TransactionIsolationLevel:{Serializable:'Serializable'}};
function method(s=source){const a=s.indexOf('  async createMetricVersion('),b=s.indexOf('  async activateMetricVersion(',a);assert.ok(a>=0&&b>a);return s.slice(a,b)}
function actualService(db,s=source){
 const src=`class S { constructor(prisma){this.prisma=prisma;} finite(v){if(typeof v!=='number'||!Number.isFinite(v))throw new BadRequestException('finite');return v;} integer(v){if(!Number.isInteger(v))throw new BadRequestException('integer');return v;}\n${method(s)}};module.exports=S;`;
 const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
 assert.equal((compiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
 const m={exports:null};new Function('module','Prisma','BadRequestException','ConflictException','NotFoundException','normalizeUnitCode',compiled.outputText)(m,Prisma,BadRequestException,ConflictException,NotFoundException,raw=>{
   if(typeof raw!=='string'||!/^[A-Z0-9_]+$/.test(raw))throw new BadRequestException('unit code');return raw;
 });return new m.exports(db);
}
function fixture({metricActive=true,units=[{code:'KG',dimension:'mass',active:true},{code:'LB',dimension:'mass',active:true}],conflicts=0,otherUnique=false,holdPair=false}={}){
 const state={versions:[],tx:0,creates:0,conflicts,units,metricActive};
 let reached=0,unblock;
 const release=new Promise(resolve=>unblock=resolve);
 const db={
  $queryRaw:async()=>[{id:'metric-1'}],
  observationType:{findUnique:async()=>({id:'metric-1',active:state.metricActive})},
  measurementUnit:{findMany:async({where})=>state.units.filter(u=>where.code.in.includes(u.code)&&u.active)},
  observationTypeVersion:{
   findFirst:async()=>[...state.versions].sort((a,b)=>b.version-a.version)[0]??null,
   create:async({data})=>{
    state.creates++;
    if(holdPair&&data.version===1&&reached<2){reached++;if(reached===2)unblock();await release;}
    if(otherUnique)throw Object.assign(new Error('other unique'),{code:'P2002',meta:{target:['code']}});
    if(state.conflicts>0){state.conflicts--;throw Object.assign(new Error('write serialization failure'),{code:'P2034'});}
    if(state.versions.some(v=>v.observationTypeId===data.observationTypeId&&v.version===data.version)){
     throw Object.assign(new Error('duplicate version'),{code:'P2002',meta:{target:['observationTypeId','version']}});
    }
    const entry={id:'synthetic-'+(state.versions.length+1),...data};state.versions.push(entry);return entry;
   }
  }
 };
 const prisma={...db,$transaction:async(fn,opts)=>{state.tx++;assert.equal(opts?.isolationLevel,'Serializable');return fn(db)}};
 return {state,subject:actualService(prisma)};
}
const input={canonicalUnitCode:'KG',allowedUnitCodes:['KG','LB'],minCanonical:0,maxCanonical:100,precision:2};
const actor={accountId:'synthetic-admin'};

test('ADM-02 version allocation must verify units and write inside one serializable transaction',()=>{
 const body=method();
 assert.match(body,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
 assert.match(body,/tx\.\$queryRaw`SELECT "id" FROM "ObservationType" WHERE "id" = \${metricId} FOR UPDATE`/);
 assert.match(body,/tx\.observationType\.findUnique\(/);
 assert.match(body,/tx\.measurementUnit\.findMany\(/);
 assert.match(body,/tx\.observationTypeVersion\.findFirst\(/);
 assert.match(body,/tx\.observationTypeVersion\.create\(/);
 assert.match(body,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
});

test('ADM-02 two simultaneous draft creates receive distinct versions, not a P2002 error',async()=>{
 const {subject,state}=fixture({holdPair:true});
 const outcome=await Promise.allSettled([subject.createMetricVersion(actor,'metric-1',input),subject.createMetricVersion(actor,'metric-1',input)]);
 assert.deepEqual(outcome.map(x=>x.status),['fulfilled','fulfilled']);
 assert.deepEqual(state.versions.map(v=>v.version).sort((a,b)=>a-b),[1,2]);
 assert.equal(state.versions.every(v=>v.status==='DRAFT'),true);
 assert.ok(state.tx>=2);
});

test('ADM-02 transient serializable failure retries without losing a draft',async()=>{
 const {subject,state}=fixture({conflicts:1});
 const v=await subject.createMetricVersion(actor,'metric-1',input);
 assert.equal(v.version,1);assert.equal(state.tx,2);assert.equal(state.versions.length,1);
});

test('ADM-02 exhaustion reports conflict without a draft write',async()=>{
 const {subject,state}=fixture({conflicts:3});
 await assert.rejects(subject.createMetricVersion(actor,'metric-1',input),ConflictException);
 assert.equal(state.tx,3);assert.equal(state.versions.length,0);
});

test('ADM-02 unrelated uniqueness conflicts fail closed and are not retried',async()=>{
 const {subject,state}=fixture({otherUnique:true});
 await assert.rejects(subject.createMetricVersion(actor,'metric-1',input),e=>e.code==='P2002');
 assert.equal(state.tx,1);assert.equal(state.versions.length,0);
});

test('ADM-02 inactive metric and mismatched units reject without partial write',async()=>{
 for(const options of [{metricActive:false},{units:[{code:'KG',dimension:'mass',active:true},{code:'LB',dimension:'length',active:true}]},{units:[{code:'KG',dimension:'mass',active:true},{code:'LB',dimension:'mass',active:false}]}]){
  const {subject,state}=fixture(options);
  await assert.rejects(subject.createMetricVersion(actor,'metric-1',input),e=>e instanceof BadRequestException||e instanceof ConflictException);
  assert.equal(state.versions.length,0);
 }
});

test('ADM-02 normal input preserves draft precision and clinical bounds',async()=>{
 const {subject,state}=fixture();const v=await subject.createMetricVersion(actor,'metric-1',input);
 assert.deepEqual({version:v.version,status:v.status,precision:v.precision,minCanonical:v.minCanonical,maxCanonical:v.maxCanonical},
 {version:1,status:'DRAFT',precision:2,minCanonical:0,maxCanonical:100});
 assert.equal(state.versions.length,1);
});

for(const [name,marker,mutated] of [
 ['source skips serializable wrapper','this.prisma.$transaction(async (tx) => {','this.prisma.$transaction(async () => {'],
 ['source reads metric outside tx','tx.observationType.findUnique','this.prisma.observationType.findUnique'],
 ['source reads latest outside tx','tx.observationTypeVersion.findFirst','this.prisma.observationTypeVersion.findFirst'],
 ['source writes outside tx','tx.observationTypeVersion.create','this.prisma.observationTypeVersion.create'],
 ['source drops isolation','isolationLevel: Prisma.TransactionIsolationLevel.Serializable','isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted'],
 ['source removes row lock','tx.$queryRaw`SELECT \"id\" FROM \"ObservationType\" WHERE \"id\" = ${metricId} FOR UPDATE`;','void 0;'],
]){
 test('ADM-02 regression rejects mutation: '+name,()=>{
  const body=method();assert.ok(body.includes(marker));const text=body.replace(marker,mutated);assert.notEqual(text,body);
  assert.throws(()=>{
   assert.match(text,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
   assert.match(text,/tx\.\$queryRaw`SELECT "id" FROM "ObservationType" WHERE "id" = \${metricId} FOR UPDATE`/);
   assert.match(text,/tx\.observationType\.findUnique\(/);
   assert.match(text,/tx\.observationTypeVersion\.findFirst\(/);
   assert.match(text,/tx\.observationTypeVersion\.create\(/);
   assert.match(text,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
   assert.doesNotMatch(text,/this\.prisma\.observationType(?:Version)?\.(?:findUnique|findFirst|create)\(/);
  });
 });
}
