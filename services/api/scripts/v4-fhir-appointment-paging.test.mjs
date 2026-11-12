// FHIR Appointment pagination: fail closed at the actual 200-row source window.
// Exact source service + paging helper, synthetic authorized data only.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const common=require(process.env.CP_NEST_COMMON_PATH || '@nestjs/common');
function source(relative,imports={}){
 const path=fileURLToPath(new URL(relative,import.meta.url));
 const compile=ts.transpileModule(readFileSync(path,'utf8'),{fileName:path,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true}});
 assert.deepEqual((compile.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
 const module={exports:{}};
 vm.runInThisContext(`(function(require,module,exports){\n${compile.outputText}\n})`,{filename:path})(name=>{
  if(!Object.hasOwn(imports,name))throw Error('Unexpected FHIR import '+name);return imports[name];
 },module,module.exports);
 return module.exports;
}
const {FhirSearchSupportService}=source('../src/modules/fhir/fhir-search-support.service.ts',{'@nestjs/common':common});
const {FhirSearchService}=source('../src/modules/fhir/fhir-search.service.ts',{'@nestjs/common':common});
const principal={accountId:'synthetic-patient-account',role:'PATIENT',sessionId:'synthetic-session'};
function fixture(total=35,{status=i=>i%2===0?'booked':'cancelled',visible=total}={}){
 const calls=[];
 const rows=Array.from({length:visible},(_,i)=>({resource:{resourceType:'Appointment',id:'synthetic-appt-'+i,status:status(i)}}));
 const fhir={async appointmentsForPatient(_principal,patient){
  calls.push({method:'source',patient});return {resourceType:'Bundle',type:'searchset',total,entry:rows};
 }};
 const audit={async write(item){calls.push({method:'audit',item})}};
 const svc=new FhirSearchService(fhir,new FhirSearchSupportService(),audit);
 const run=(params={})=>svc.appointments(principal,{patient:'Patient/synthetic-patient',...params});
 return {svc,calls,run};
}
const status=async(result,expected)=>{await assert.rejects(result,e=>e.getStatus?.()===expected)};
test('Default search first page carries total 35 and next link',async()=>{
 const f=fixture();const b=await f.run();assert.equal(b.total,35);assert.equal(b.entry.length,20);
 assert.ok(b.link.find(x=>x.relation==='next')?.url.includes('_offset=20'));
 assert.equal(b.link.filter(x=>x.relation==='previous').length,0);
});
test('Count 100 is valid and returns exactly requested resources',async()=>{
 const f=fixture(125);const b=await f.run({_count:'100'});
 assert.equal(b.total,125);assert.equal(b.entry.length,100);
 assert.ok(b.link.find(x=>x.relation==='next')?.url.includes('_offset=100'));
});
test('Count 101 is rejected before backend read',async()=>{
 const f=fixture();await status(f.run({_count:'101'}),400);assert.equal(f.calls.length,0);
});
test('Count 0 is rejected',async()=>{await status(fixture().run({_count:'0'}),400)});
test('Negative count is rejected',async()=>{await status(fixture().run({_count:'-1'}),400)});
test('Scientific count is rejected',async()=>{await status(fixture().run({_count:'1e2'}),400)});
test('Repeated _count is rejected',async()=>{await status(fixture().run({_count:['20','100']}),400)});
test('Offset above 10000 is rejected',async()=>{await status(fixture().run({_offset:'10001'}),400)});
test('Repeated patient selector is rejected',async()=>{await status(fixture().run({patient:['Patient/a','Patient/b']}),400)});
test('Missing patient selector is rejected',async()=>{await status(fixture().run({patient:''}),400)});
test('Unknown search parameter rejected',async()=>{await status(fixture().run({foobar:'1'}),400)});
test('Valid comma-separated status filter recalculates exact total',async()=>{
 const f=fixture(30);const b=await f.run({status:'booked'});assert.equal(b.total,15);
 assert.equal(b.entry.length,15);assert.ok(b.entry.every(x=>x.resource.status==='booked'));
});
test('Unrecognized status token rejected without backend fetch',async()=>{
 const f=fixture();await status(f.run({status:'unknown'}),400);assert.equal(f.calls.length,0);
});
test('FHIR OR syntax status rejected rather than interpreted',async()=>{await status(fixture().run({status:'booked|cancelled'}),400)});
test('Source with exactly 199 rows remains page-exact',async()=>{
 const b=await fixture(199).run({_count:'100',_offset:'100'});assert.equal(b.total,199);assert.equal(b.entry.length,99);
 assert.ok(!b.link.some(x=>x.relation==='next'));
 assert.ok(b.link.some(x=>x.relation==='previous'));
});
test('Exactly 200 source rows fail closed rather than presenting truncated totals',async()=>{
 const f=fixture(200);await status(f.run({_count:'100'}),409);
 assert.equal(f.calls.filter(x=>x.method==='audit').length,0);
});
test('Truncated source of 201 rows with 200 entries fails closed',async()=>{
 const f=fixture(201,{visible:200});await status(f.run({_count:'20'}),409);
 assert.equal(f.calls.filter(x=>x.method==='audit').length,0);
});
test('Audit reports selected patient and filtered total but no sensitive payload',async()=>{
 const f=fixture(6);await f.run({status:'cancelled',_count:'2',_offset:'1'});
 const a=f.calls.find(x=>x.method==='audit').item;
 assert.equal(a.action,'FHIR_APPOINTMENT_PAGED_SEARCH');assert.equal(a.objectId,'synthetic-patient');
 assert.equal(a.metadata.total,3);assert.equal(a.metadata.count,2);assert.equal(a.metadata.offset,1);
 assert.equal(JSON.stringify(a).includes('Synthetic secret'),false);
});
