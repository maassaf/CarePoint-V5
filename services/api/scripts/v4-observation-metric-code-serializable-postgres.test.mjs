// Isolated synthetic-only PostgreSQL probe: renaming observation type code
// while its first clinical version is being created. Does NOT touch V4/V3
// databases, prove authenticated HTTP UAT, or establish PRIMARY_READY.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const {Prisma,PrismaClient}=require('@prisma/client');
const url=new URL(process.env.DATABASE_URL||'postgresql://invalid.invalid/invalid');
const local=['127.0.0.1','localhost'].includes(url.hostname)&&
 url.username==='cpv4_unit_dim'&&url.pathname==='/cpv4_unit_dimension_synthetic'&&
 Boolean(url.port)&&url.port!=='5432';
const ci=process.env.CI==='true'&&
 process.env.CAREPOINT_RICH_TEST_DATA_CONFIRM==='RESET_AND_CREATE_RICH_SYNTHETIC_DATA'&&
 ['postgres','127.0.0.1','localhost'].includes(url.hostname)&&
 url.username==='carepoint_v4_ci'&&url.pathname==='/carepoint_v4_ci_test'&&url.port==='5432';
if(process.env.CAREPOINT_V4_METRIC_CODE_PG_CONFIRM!=='DISPOSABLE_SYNTHETIC_ONLY'||!(local||ci))
 throw new Error('Metric code guard requires an explicitly confirmed disposable synthetic DB');
class BadRequestException extends Error{}
class ConflictException extends Error{}
class NotFoundException extends Error{}
const source=readFileSync(new URL('../src/modules/observation/observation.service.ts',import.meta.url),'utf8');
const a=source.indexOf('  async updateMetric('),b=source.indexOf('  async setMetricActive(',a);
assert.ok(a>0&&b>a,'production updateMetric method must be present');
const method=source.slice(a,b);
const transpiled=ts.transpileModule(`class S{constructor(prisma){this.prisma=prisma;}
 dimension(v){if(typeof v!=='string'||!v)throw new BadRequestException('category');return v;}
 labels(v){if(!v||typeof v.en!=='string')throw new BadRequestException('labels');return v;}
 ${method}}
 module.exports=S;`,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal((transpiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
const m={exports:null};
new Function('module','Prisma','BadRequestException','ConflictException','NotFoundException','normalizeMetricCode',transpiled.outputText)(
 m,Prisma,BadRequestException,ConflictException,NotFoundException,code=>{
  if(typeof code!=='string'||!/^[_A-Z0-9]+$/.test(code))throw new BadRequestException('invalid code');return code;
 });
const client=new PrismaClient({datasources:{db:{url:process.env.DATABASE_URL}}});
const actor={accountId:'synthetic-metric-code-actor'};
let pass=0;
async function newMetric(i){return client.observationType.create({data:{code:`V4MC_${i}_ORIGINAL`,category:'synthetic',labels:{en:'Original label'}}});}
async function addVersion(metric){return client.observationTypeVersion.create({data:{observationTypeId:metric.id,version:1,status:'DRAFT',canonicalUnitCode:'V4MC_TEST_UNIT',allowedUnitCodes:['V4MC_TEST_UNIT']}});}
async function cleanup(metric){await client.observationType.delete({where:{id:metric.id}});}
async function renameAllowed(i){const metric=await newMetric(i);
 try{const result=await new m.exports(client).updateMetric(actor,metric.id,{code:`V4MC_${i}_RENAMED`});
  assert.equal(result.code,`V4MC_${i}_RENAMED`);pass++;
 }finally{await cleanup(metric);}}
async function renameDenied(i){const metric=await newMetric(i);
 try{await addVersion(metric);
  const s=new m.exports(client);
  await assert.rejects(s.updateMetric(actor,metric.id,{code:`V4MC_${i}_BAD`,labels:{en:'Bad rename'}}),ConflictException);
  let value=await client.observationType.findUniqueOrThrow({where:{id:metric.id}});
  assert.equal(value.code,metric.code);assert.equal(value.labels.en,'Original label');
  await s.updateMetric(actor,metric.id,{labels:{en:'Allowed relabel'}});
  value=await client.observationType.findUniqueOrThrow({where:{id:metric.id}});
  assert.equal(value.code,metric.code);assert.equal(value.labels.en,'Allowed relabel');pass++;
 }finally{await cleanup(metric);}}
async function forcedRace(i){const metric=await newMetric(i);
 let gateReached,unblock;
 const ready=new Promise(resolve=>gateReached=resolve);
 const go=new Promise(resolve=>unblock=resolve);
 let once=true;
 const gated={$transaction:(callback,opts)=>client.$transaction(async(tx)=>{
  const guarded=new Proxy(tx,{get(target,key){
   if(key!=="$queryRaw")return target[key];
   return async(...args)=>{
    if(once){once=false;gateReached();await go;}
    return target.$queryRaw(...args);
   };
  }});
  return callback(guarded);
 },opts)};
 try{
  const pending=new m.exports(gated).updateMetric(actor,metric.id,
   {code:`V4MC_${i}_STALE`,labels:{en:'Must stay original'}});
  await Promise.race([ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('race gate timeout')),12000))]);
  await addVersion(metric);
  unblock();
  await assert.rejects(pending,ConflictException);
  const record=await client.observationType.findUniqueOrThrow({where:{id:metric.id}});
  assert.equal(record.code,metric.code,'concurrent version must preserve the original code');
  assert.equal(record.labels.en,'Original label','no stale mixed metadata write');
  assert.equal(await client.observationTypeVersion.count({where:{observationTypeId:metric.id}}),1);
  pass++;
 }finally{
  unblock?.();await cleanup(metric);
 }}
async function notFound(){const s=new m.exports(client);
 await assert.rejects(s.updateMetric(actor,'00000000-0000-4000-8000-000000000000',{code:'V4MC_UNKNOWN'}),NotFoundException);
 pass++;}
try{
 await client.measurementUnit.create({data:{code:'V4MC_TEST_UNIT',dimension:'mass',labels:{en:'Synthetic unit'}}});
 await renameAllowed(1);
 await renameDenied(2);
 await forcedRace(3);
 await forcedRace(4);
 await notFound();
 assert.equal(await client.observationType.count({where:{code:{startsWith:'V4MC_'}}}),0);
 console.log(`V4_METRIC_CODE_PG_PASS cases=${pass} source=actual-transpiled-TS syntheticOnly=true clinicalUAT=false`);
}finally{
 await client.observationType.deleteMany({where:{code:{startsWith:'V4MC_'}}});
 await client.measurementUnit.deleteMany({where:{code:'V4MC_TEST_UNIT'}});
 await client.$disconnect();
}
