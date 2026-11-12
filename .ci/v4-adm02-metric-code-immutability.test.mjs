import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const source=readFileSync(new URL('../services/api/src/modules/observation/observation.service.ts',import.meta.url),'utf8');
class BadRequestException extends Error{}
class NotFoundException extends Error{}
class ConflictException extends Error{}
const Prisma={TransactionIsolationLevel:{Serializable:'Serializable'}};
function body(s=source){const i=s.indexOf('  async updateMetric('),j=s.indexOf('  async setMetricActive(',i);assert.ok(i>0&&j>i);return s.slice(i,j)}
function subject(db){
 const input=`class M{constructor(prisma){this.prisma=prisma;} dimension(v){if(typeof v!=='string'||!v)throw new BadRequestException('category');return v;}
 labels(v){if(!v||typeof v.en!=='string')throw new BadRequestException('labels');return v;}
 ${body()}}
 module.exports=M;`;
 const transpiled=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 assert.equal((transpiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
 const module={exports:null};
 new Function('module','Prisma','BadRequestException','NotFoundException','ConflictException','normalizeMetricCode',transpiled.outputText)(module,Prisma,BadRequestException,NotFoundException,ConflictException,x=>{
  if(typeof x!=='string'||!/^[_A-Z0-9]+$/.test(x))throw new BadRequestException('code');return x;
 });return new module.exports(db);
}
function fixture({race=false,hasVersion=false,hasObservation=false,serializationFailures=0,missing=false}={}){
 const state={metric:missing?null:{id:'metric-1',code:'V4_OLD',category:'synthetic',labels:{en:'Unmodified'},active:true},versions:hasVersion?1:0,observations:hasObservation?1:0,revision:0,writes:0,transactions:0,failed:serializationFailures};
 let notifyReady,notifyRelease;
 const ready=new Promise(r=>notifyReady=r);const proceed=new Promise(r=>notifyRelease=r);let gateOnce=race;
 const read=async()=>state.metric?structuredClone({...state.metric,_count:{versions:state.versions,observations:state.observations}}):null;
 const apply=async(data,pending)=>{
   if(gateOnce){gateOnce=false;notifyReady();await proceed;}
   if(pending){pending.push(data);return {...state.metric,...data};}
   state.writes++;Object.assign(state.metric,data);state.revision++;return structuredClone(state.metric);
 };
 const db={observationType:{findUnique:read,update:({data})=>apply(data,null)}};
 const prisma={...db,$transaction:async(fn,opts)=>{
   state.transactions++;assert.equal(opts?.isolationLevel,'Serializable');
   const start=state.revision,pending=[];
   const tx={$queryRaw:async()=>state.metric?[{id:state.metric.id}]:[],observationType:{findUnique:read,update:({data})=>apply(data,pending)}};
   const result=await fn(tx);
   if(start!==state.revision || state.failed-->0)throw Object.assign(new Error('serialization race'),{code:'P2034'});
   for(const data of pending){Object.assign(state.metric,data);state.writes++;state.revision++;}
   return result;
 }};
 return {state,subject:subject(prisma),ready,release:()=>notifyRelease(),commitVersion:()=>{state.versions++;state.revision++;}};
}
const actor={accountId:'synthetic-admin'};

test('ADM-02 rename and version-count guard run in one Serializable transaction',()=>{
 const s=body();
 assert.match(s,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
 assert.match(s,/tx\.\$queryRaw`SELECT "id" FROM "ObservationType" WHERE "id" = \${metricId} FOR UPDATE`/);
 assert.match(s,/tx\.observationType\.findUnique\(/);
 assert.match(s,/tx\.observationType\.update\(/);
 assert.match(s,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
});

test('ADM-02 concurrent first version prevents stale code rename and partial labels',async()=>{
 const f=fixture({race:true});
 const pending=f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW',labels:{en:'Invalid stale label'}});
 await Promise.race([f.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('race fixture timeout')),3000))]);
 f.commitVersion();f.release();
 await assert.rejects(pending,ConflictException);
 assert.equal(f.state.metric.code,'V4_OLD');
 assert.equal(f.state.metric.labels.en,'Unmodified');
 assert.equal(f.state.writes,0);
});

test('ADM-02 rename before any version remains supported',async()=>{
 const f=fixture();const metric=await f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW'});
 assert.equal(metric.code,'V4_NEW');assert.equal(f.state.writes,1);
});

test('ADM-02 referenced type permits labels-only change but not code rename',async()=>{
 const f=fixture({hasVersion:true});
 const labels=await f.subject.updateMetric(actor,'metric-1',{labels:{en:'Retitled'}});
 assert.equal(labels.code,'V4_OLD');assert.equal(labels.labels.en,'Retitled');
 await assert.rejects(f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW'}),ConflictException);
 assert.equal(f.state.writes,1);
});

test('ADM-02 observations protect code even with zero versions',async()=>{
 const f=fixture({hasObservation:true});
 await assert.rejects(f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW',category:'changed'}),ConflictException);
 assert.equal(f.state.metric.category,'synthetic');assert.equal(f.state.writes,0);
});

test('ADM-02 serializable conflict retries bounded and rechecks state',async()=>{
 const f=fixture({serializationFailures:1});
 await f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW'});
 assert.equal(f.state.transactions,2);assert.equal(f.state.writes,1);
});

test('ADM-02 serializable conflict exhaustion fails without update',async()=>{
 const f=fixture({serializationFailures:3});
 await assert.rejects(f.subject.updateMetric(actor,'metric-1',{code:'V4_NEW'}),ConflictException);
 assert.equal(f.state.transactions,3);assert.equal(f.state.writes,0);
});

test('ADM-02 invalid active mix fails without side effects',async()=>{
 const f=fixture();
 for(const active of [false,'false',null,0]){
  await assert.rejects(f.subject.updateMetric(actor,'metric-1',{active,labels:{en:'Invalid'}}),BadRequestException);
 }
 assert.equal(f.state.writes,0);
});

test('ADM-02 unknown type remains 404',async()=>{
 const f=fixture({missing:true});await assert.rejects(f.subject.updateMetric(actor,'unknown',{code:'V4_NEW'}),NotFoundException);
 assert.equal(f.state.writes,0);
});

for(const [name,from,to] of [
 ['transaction removed','this.prisma.$transaction(async (tx) => {','this.prisma.$transaction(async () => {'],
 ['read outside transaction','tx.observationType.findUnique','this.prisma.observationType.findUnique'],
 ['write outside transaction','tx.observationType.update','this.prisma.observationType.update'],
 ['isolation lowered','isolationLevel: Prisma.TransactionIsolationLevel.Serializable','isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted'],
 ['row lock bypassed','tx.$queryRaw`SELECT \"id\" FROM \"ObservationType\" WHERE \"id\" = ${metricId} FOR UPDATE`;','void 0;'],
]){
 test('ADM-02 source mutation rejected: '+name,()=>{
  const s=body();assert.ok(s.includes(from));const changed=s.replace(from,to);assert.notEqual(s,changed);
  assert.throws(()=>{
   assert.match(changed,/this\.prisma\.\$transaction\(async \(tx\) => \{/);
   assert.match(changed,/tx\.\$queryRaw`SELECT "id" FROM "ObservationType" WHERE "id" = \${metricId} FOR UPDATE`/);
   assert.match(changed,/tx\.observationType\.findUnique\(/);
   assert.match(changed,/tx\.observationType\.update\(/);
   assert.match(changed,/isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
   assert.doesNotMatch(changed,/this\.prisma\.observationType\.(?:findUnique|update)\(/);
  });
 });
}
