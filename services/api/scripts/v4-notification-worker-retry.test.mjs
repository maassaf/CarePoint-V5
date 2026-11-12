// Candidate-source notification worker retry, lease and failure tests.
// All delivery gateways and persistence are synthetic and in-process.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || 'typescript');
const path=fileURLToPath(new URL('../src/modules/communications/notification-outbox-worker.service.ts',import.meta.url));
const compiled=ts.transpileModule(readFileSync(path,'utf8'),{
  fileName:path,reportDiagnostics:true,
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,experimentalDecorators:true},
});
assert.deepEqual((compiled.diagnostics||[]).filter(x=>x.category===ts.DiagnosticCategory.Error),[]);
class AuditStub {} class GatewayStub {} class StoreStub {}
const imports={
  '@nestjs/common':{Injectable:()=>cls=>cls},
  'node:crypto':require('node:crypto'),
  '../../infrastructure/audit/audit.service':{DatabaseAuditService:AuditStub},
  './notification-gateway.service':{NotificationGatewayService:GatewayStub},
  './notification-outbox-store.service':{NotificationOutboxStoreService:StoreStub},
};
const module={exports:{}};
vm.runInThisContext('(function(require,module,exports){\n'+compiled.outputText+'\n})',{filename:path})(
  name=>{if(!Object.hasOwn(imports,name))throw Error('Unexpected dependency '+name);return imports[name]},
  module,module.exports,
);
const {NotificationOutboxWorkerService:Worker,notificationWorkerConfiguration:configuration}=module.exports;
const empty=()=>({claimed:0,sent:0,skipped:0,requeued:0,failed:0});
function fixture(opts={}){
  const calls=[];
  const item={
    id:'synthetic-delivery',notificationId:'synthetic-notification',
    channel:opts.channel||'IN_APP',attemptCount:opts.attempts||1,
    notification:{id:'synthetic-notification',accountId:'synthetic-patient',
      dedupeKey:'synthetic-patient:one',entityType:'CLINICAL_ORDER',
      entityId:'synthetic-order',safeTitleKey:'notification.clinical.lab-result.title',
      safeTitleVersion:1,safeBodyKey:'notification.clinical.lab-result.body',safeBodyVersion:1},
  };
  const store={
    async recoverable(limit){calls.push(['recoverable',limit]);if(opts.errorRecover)throw Error('synthetic DB unavailable');return [{id:item.id}]},
    async claim(id,owner,seconds){calls.push(['claim',id,seconds]);return opts.noClaim?null:item},
    async routingContext(){calls.push(['routing']);return {enabled:opts.enabled!==false,locale:'en',destinationRef:opts.destination===undefined?'synthetic-endpoint':opts.destination}},
    async markSent(id,owner,ref){calls.push(['sent',id,ref]);return opts.lostLease!==true},
    async markSkipped(){calls.push(['skip']);return true},
    async requeue(id,owner,when,code){calls.push(['requeue',when,code]);return true},
    async markFailed(id,owner,code){calls.push(['failed',code]);return true},
  };
  const gateway={async send(payload){calls.push(['send',payload]);if(opts.send)return opts.send(payload);return {reference:'synthetic-reference'}}};
  const audit={async write(event){calls.push(['audit',event]);if(opts.auditError)throw Error('synthetic audit unavailable')}};
  return {worker:new Worker(store,gateway,audit),item,calls};
}
const count=(calls,kind)=>calls.filter(([key])=>key===kind).length;
test('Default configuration is bounded',()=>{
  assert.deepEqual(configuration({}),{enabled:true,pollMs:1000,leaseSeconds:60,batchSize:25,maxAttempts:5,retryBaseSeconds:5});
});
test('Production cannot disable worker',()=>{
  assert.throws(()=>configuration({NODE_ENV:'production',NOTIFICATION_WORKER_ENABLED:'false'}),/forbidden/i);
  assert.equal(configuration({NODE_ENV:'development',NOTIFICATION_WORKER_ENABLED:'false'}).enabled,false);
});
test('Invalid numeric and boolean worker options fail closed',()=>{
  for(const x of [
    {NOTIFICATION_WORKER_BATCH_SIZE:'101'},{NOTIFICATION_WORKER_LEASE_SECONDS:'2'},
    {NOTIFICATION_WORKER_POLL_MS:'99'},{NOTIFICATION_MAX_ATTEMPTS:'21'},
    {NOTIFICATION_RETRY_BASE_SECONDS:'0'},{NOTIFICATION_WORKER_ENABLED:'maybe'},
  ])assert.throws(()=>configuration(x));
});
test('In-app delivery marked sent without external gateway',async()=>{
  const f=fixture();assert.equal((await f.worker.runOnce()).sent,1);
  assert.equal(count(f.calls,'send'),0);
});
test('Opted-out external channel skipped',async()=>{
  const f=fixture({channel:'EMAIL',enabled:false});assert.equal((await f.worker.runOnce()).skipped,1);
  assert.equal(count(f.calls,'send'),0);
});
test('Enabled external channel without destination skipped',async()=>{
  const f=fixture({channel:'SMS',destination:''});assert.equal((await f.worker.runOnce()).skipped,1);
  assert.equal(count(f.calls,'send'),0);
});
test('Synthetic external send records gateway reference',async()=>{
  const f=fixture({channel:'PUSH'});
  assert.equal((await f.worker.runOnce()).sent,1);
  assert.equal(f.calls.find(([key])=>key==='sent')?.[3]??f.calls.find(([key])=>key==='sent')?.[2],'synthetic-reference');
});
test('Lost lease prevents false sent count',async()=>{
  const f=fixture({channel:'EMAIL',lostLease:true});
  assert.equal((await f.worker.runOnce()).sent,0);
});
test('First gateway failure requeues with safe code and roughly 5 second delay',async()=>{
  const start=Date.now();
  const f=fixture({channel:'EMAIL',send:async()=>{throw Error('Synthetic patient detail is private')}});
  assert.equal((await f.worker.runOnce()).requeued,1);
  const rec=f.calls.find(([key])=>key==='requeue');
  assert.ok(rec[1].getTime()>=start+4000&&rec[1].getTime()<start+10000);
  assert.equal(rec[2],'Error');
  assert.equal(JSON.stringify(rec).includes('Synthetic patient detail'),false);
});
test('Max attempts mark permanently failed and record privacy-safe audit',async()=>{
  const f=fixture({channel:'SMS',attempts:5,send:async()=>{throw Error('Sensitive patient name')}});
  const result=await f.worker.runOnce();assert.equal(result.failed,1);
  const event=f.calls.find(([name])=>name==='audit')?.[1];
  assert.equal(event.action,'NOTIFICATION_DELIVERY_EXHAUSTED');
  assert.deepEqual(event.metadata,{channel:'SMS',attemptCount:5,errorCode:'Error'});
  assert.equal(JSON.stringify(event).includes('Sensitive patient name'),false);
});
test('Audit error does not convert exhausted work into a second delivery',async()=>{
  const f=fixture({channel:'EMAIL',attempts:5,send:async()=>{throw Error('offline')},auditError:true});
  assert.equal((await f.worker.runOnce()).failed,1);
  assert.equal(count(f.calls,'send'),1);
});
test('Duplicate claim and unexpected polling errors fail safely',async()=>{
  const first=fixture({noClaim:true});
  assert.deepEqual(await first.worker.runOnce(),empty());
  const second=fixture({errorRecover:true});
  assert.deepEqual(await second.worker.runOnce(),empty());
});
test('Reentrant runOnce cannot process an existing lease twice',async()=>{
  let release,signal;
  const gate=new Promise(resolve=>release=resolve);
  const entered=new Promise(resolve=>signal=resolve);
  const f=fixture({channel:'EMAIL',send:async()=>{signal();await gate;return {reference:'synthetic'}}});
  const first=f.worker.runOnce();
  await entered;
  assert.deepEqual(await f.worker.runOnce(),empty());
  release();
  assert.equal((await first).sent,1);
  assert.equal(count(f.calls,'claim'),1);
  assert.equal(count(f.calls,'send'),1);
});
