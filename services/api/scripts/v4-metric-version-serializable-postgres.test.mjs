// Synthetic-only, opt-in PostgreSQL proof of concurrent clinical draft
// version allocation; execute the actual transpiled production TS method.
// Not HTTP, clinical UAT, production data or a deployment attestation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const {Prisma,PrismaClient}=require('@prisma/client');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid.invalid/invalid');
const local=['127.0.0.1','localhost'].includes(url.hostname)&&url.username==='cpv4_unit_dim'&&
  url.pathname==='/cpv4_unit_dimension_synthetic'&&Boolean(url.port)&&url.port!=='5432';
const ci=process.env.CI==='true'&&
  process.env.CAREPOINT_RICH_TEST_DATA_CONFIRM==='RESET_AND_CREATE_RICH_SYNTHETIC_DATA'&&
  ['postgres','127.0.0.1','localhost'].includes(url.hostname)&&
  url.username==='carepoint_v4_ci'&&url.pathname==='/carepoint_v4_ci_test'&&url.port==='5432';
if(process.env.CAREPOINT_V4_METRIC_VERSION_PG_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||!(local||ci))
  throw new Error('Metric version test requires explicitly confirmed disposable synthetic PostgreSQL');
class BadRequestException extends Error {}
class ConflictException extends Error {}
class NotFoundException extends Error {}
const source=readFileSync(new URL('../src/modules/observation/observation.service.ts',import.meta.url),'utf8');
const a=source.indexOf('  async createMetricVersion('),b=source.indexOf('  async activateMetricVersion(',a);
assert.ok(a>=0&&b>a,'actual createMetricVersion source boundaries required');
const body=source.slice(a,b);
const transpiled=ts.transpileModule(`class S { constructor(prisma){this.prisma=prisma;}
finite(v){if(typeof v!=='number'||!Number.isFinite(v))throw new BadRequestException('non-finite');return v;}
integer(v){if(!Number.isInteger(v))throw new BadRequestException('not integer');return v;}
${body}
};module.exports=S;`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
assert.equal((transpiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
const wrapper={exports:null};
new Function('module','Prisma','BadRequestException','ConflictException','NotFoundException','normalizeUnitCode',transpiled.outputText)(
  wrapper,Prisma,BadRequestException,ConflictException,NotFoundException,raw=>{
    if(typeof raw!=='string'||!/^[A-Z0-9_]+$/.test(raw))throw new BadRequestException('bad unit');return raw;
  });
const client=new PrismaClient({datasources:{db:{url:process.env.DATABASE_URL}}});
const actor={accountId:'synthetic-v4-version-allocator-only'};
const input={canonicalUnitCode:'V4MV_UNIT_KG',allowedUnitCodes:['V4MV_UNIT_KG','V4MV_UNIT_LB'],minCanonical:0,maxCanonical:100,precision:2};
let passed=0;
async function createUnits(){
 for(const code of ['V4MV_UNIT_KG','V4MV_UNIT_LB'])await client.measurementUnit.upsert({where:{code},
  create:{code,dimension:'mass',labels:{en:'Synthetic '+code}},
  update:{dimension:'mass',active:true,labels:{en:'Synthetic '+code}}});
}
async function createMetric(i){return client.observationType.create({
 data:{code:`V4MV_METRIC_${i}`,category:'synthetic',labels:{en:'Synthetic metric '+i}}});}
async function cleanup(metric){await client.observationType.delete({where:{id:metric.id}});}
async function sequential(i){const metric=await createMetric(i);
 try{const s=new wrapper.exports(client);const first=await s.createMetricVersion(actor,metric.id,input);
  const second=await s.createMetricVersion(actor,metric.id,input);
  assert.deepEqual([first.version,second.version],[1,2]);
  assert.equal(first.status,'DRAFT');assert.equal(second.status,'DRAFT');passed++;
 }finally{await cleanup(metric);}}
async function forcedRace(i){const metric=await createMetric(i);
 let reached=0,release;const barrier=new Promise(r=>release=r);
 let signal;const ready=new Promise(r=>signal=r);
 const gated={ $transaction:(callback,opts)=>client.$transaction(async(tx)=>{
  const guarded=new Proxy(tx,{get(target,key){
   if(key!=='observationTypeVersion')return target[key];
   const original=target.observationTypeVersion;
   return new Proxy(original,{get(o,operation){
    if(operation!=='create')return o[operation];
    return async(args)=>{
     if(args?.data?.observationTypeId===metric.id && reached<2){reached++;if(reached===2)signal();await barrier;}
     return original.create(args);
    };
   }});
  }});return callback(guarded);
 },opts)};
 try{
  const s=new wrapper.exports(gated);
  const promises=[s.createMetricVersion(actor,metric.id,input),s.createMetricVersion(actor,metric.id,input)];
  await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('version race barrier timeout')),12000))]);
  release();
  const results=await Promise.allSettled(promises);
  assert.deepEqual(results.map(r=>r.status),['fulfilled','fulfilled'],
    'both concurrent draft requests must obtain a distinct saved version');
  assert.deepEqual(results.map(r=>r.value.version).sort((a,b)=>a-b),[1,2]);
  const saved=await client.observationTypeVersion.findMany({where:{observationTypeId:metric.id},orderBy:{version:'asc'}});
  assert.deepEqual(saved.map(r=>r.version),[1,2]);
  assert.ok(saved.every(v=>v.status==='DRAFT'));
  passed++;
 }finally{
  release?.();await cleanup(metric);
 }}
async function invalidParent(i){const metric=await createMetric(i);
 try{
  await client.observationType.update({where:{id:metric.id},data:{active:false}});
  const s=new wrapper.exports(client);
  await assert.rejects(s.createMetricVersion(actor,metric.id,input),ConflictException);
  assert.equal(await client.observationTypeVersion.count({where:{observationTypeId:metric.id}}),0);
  passed++;
 }finally{await cleanup(metric);}}
async function invalidUnit(i){const metric=await createMetric(i);
 try{
  const s=new wrapper.exports(client);
  await assert.rejects(s.createMetricVersion(actor,metric.id,{...input,allowedUnitCodes:['V4MV_UNIT_KG','DOES_NOT_EXIST']}),BadRequestException);
  assert.equal(await client.observationTypeVersion.count({where:{observationTypeId:metric.id}}),0);
  passed++;
 }finally{await cleanup(metric);}}
try{
 await createUnits();
 await sequential(1);
 await forcedRace(2);
 await forcedRace(3);
 await invalidParent(4);
 await invalidUnit(5);
 assert.equal(await client.observationType.count({where:{code:{startsWith:'V4MV_METRIC_'}}}),0);
 console.log(`V4_METRIC_VERSION_PG_PASS cases=${passed} source=actual-transpiled-TS syntheticOnly=true clinicalUAT=false`);
}finally{
 await client.observationType.deleteMany({where:{code:{startsWith:'V4MV_METRIC_'}}});
 for(const code of ['V4MV_UNIT_KG','V4MV_UNIT_LB'])await client.measurementUnit.deleteMany({where:{code}});
 await client.$disconnect();
}
