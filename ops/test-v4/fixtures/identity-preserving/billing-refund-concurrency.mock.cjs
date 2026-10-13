const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const Module=require('node:module');
const ts=require('typescript');
const {Prisma}=require('@prisma/client');

const path='/app/services/api/src/modules/billing/billing.service.ts';
const originalLoad=Module._load;
Module._load=function(id,parent,isMain){
 if(id==='../../infrastructure/prisma/prisma.module') return {PrismaService:class{}};
 if(id==='../../infrastructure/audit/audit.service') return {DatabaseAuditService:class{}};
 if(id==='./payment-gateway.service') return {PaymentGatewayService:class{}};
 if(id==='./insurance-gateway.service') return {InsuranceGatewayService:class{}};
 if(id==='./professional-dashboard.engine') return {
  dashboardFinancials:()=>({}),dashboardPeriod:()=> 'week',DASHBOARD_PERIOD_DAYS:{week:7}
 };
 return originalLoad.apply(this,arguments);
};
let BillingService;
try{
 const compiled=ts.transpileModule(fs.readFileSync(path,'utf8'),{
  fileName:path,reportDiagnostics:true,
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
    esModuleInterop:true,experimentalDecorators:true,emitDecoratorMetadata:false}
 });
 assert.equal((compiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
 const mod=new Module(path,module);
 mod.filename=path;
 mod.paths=Module._nodeModulePaths('/app/services/api/src/modules/billing');
 mod._compile(compiled.outputText,path);
 BillingService=mod.exports.BillingService;
}finally{Module._load=originalLoad;}
assert.equal(typeof BillingService,'function');

const conflict=()=>new Prisma.PrismaClientKnownRequestError('Synthetic serializable concurrency',{
 code:'P2034',clientVersion:'7.0.0'
});
function harness(opts={}){
 let serializedFailures=opts.serializedFailures??0;
 let unhandledFailure=opts.unhandledFailure??false;
 let txCount=0;
 let pendingQueue=Promise.resolve();
 let refund={
  id:'UAT-refund-1',invoiceId:'UAT-invoice-1',providerId:'UAT-provider',
  paymentIntentId:'UAT-intent-1',amountMinor:2500,currency:'USD',
  status:opts.refundStatus??'PENDING'
 };
 let invoice={
  id:'UAT-invoice-1',amountPaidMinor:10000,
  amountRefundedMinor:opts.initialRefunded??0,status:'PAID'
 };
 let ledger=[];
 const makeTx=()=>({
  paymentRefund:{
   findUnique:async()=>({...refund}),
   updateMany:async({where,data})=>{
    if(refund.status!==where.status)return {count:0};
    refund={...refund,...data};return {count:1};
   },
   findUniqueOrThrow:async()=>({...refund})
  },
  invoice:{
   findUniqueOrThrow:async()=>({...invoice}),
   update:async({data})=>{invoice={...invoice,...data};return {...invoice}}
  },
  providerLedgerEntry:{
   create:async({data})=>{
    const entry={...data};ledger.push(entry);return entry;
   }
  }
 });
 const prisma={
  async $transaction(callback,{isolationLevel}={}){
   assert.equal(isolationLevel,'Serializable');
   txCount++;
   if(serializedFailures>0){serializedFailures--;throw conflict();}
   if(unhandledFailure)throw new Error('Synthetic unrelated database failure');
   let release;
   const previous=pendingQueue;
   pendingQueue=new Promise(r=>{release=r;});
   await previous;
   // In this mock the callback uses a serializable, isolated ordered snapshot.
   // A genuine PG concurrency test remains a distinct UAT gate.
   try{return await callback(makeTx())}finally{release()}
  }
 };
 const service=new BillingService(prisma,{}, {},{});
 return {service,get txCount(){return txCount;},
  get refund(){return refund},get invoice(){return invoice},
  get ledger(){return ledger}
 };
}
async function run(v){return v.service.settleSuccessfulRefund('UAT-refund-1','UAT-ref-succeeded')}
test('a settled synthetic refund posts one negative ledger and changes invoice once',async()=>{
 const v=harness();
 const result=await run(v);
 assert.equal(result.status,'SUCCEEDED');
 assert.equal(v.invoice.amountRefundedMinor,2500);
 assert.equal(v.invoice.status,'REFUNDED');
 assert.equal(v.ledger.length,1);
 assert.equal(v.ledger[0].amountMinor,-2500);
 assert.equal(v.ledger[0].type,'REFUND');
 assert.equal(v.txCount,1);
});
test('one P2034 retries entire refund settlement and writes no duplicate ledger',async()=>{
 const v=harness({serializedFailures:1});
 const result=await run(v);
 assert.equal(result.status,'SUCCEEDED');
 assert.equal(v.txCount,2);
 assert.equal(v.ledger.length,1);
 assert.equal(v.invoice.amountRefundedMinor,2500);
});
test('two transient conflicts retry exactly three total attempts',async()=>{
 const v=harness({serializedFailures:2});
 const result=await run(v);
 assert.equal(result.status,'SUCCEEDED');
 assert.equal(v.txCount,3);
 assert.equal(v.ledger.length,1);
});
test('three P2034 conflicts fail as HTTP 409 without ledger or invoice changes',async()=>{
 const v=harness({serializedFailures:3});
 await assert.rejects(run(v),error=>error.getStatus?.()===409);
 assert.equal(v.txCount,3);
 assert.equal(v.ledger.length,0);
 assert.equal(v.invoice.amountRefundedMinor,0);
 assert.equal(v.refund.status,'PENDING');
});
test('unrelated database failures are never retried',async()=>{
 const v=harness({unhandledFailure:true});
 await assert.rejects(run(v),/Synthetic unrelated database failure/);
 assert.equal(v.txCount,1);
 assert.equal(v.ledger.length,0);
});
test('already settled refund does not repeat invoice or ledger changes',async()=>{
 const v=harness({refundStatus:'SUCCEEDED',initialRefunded:2500});
 const result=await run(v);
 assert.equal(result.status,'SUCCEEDED');
 assert.equal(v.invoice.amountRefundedMinor,2500);
 assert.equal(v.ledger.length,0);
});
test('two parallel synthetic requests produce one settled refund and ledger',async()=>{
 const v=harness();
 const results=await Promise.all([run(v),run(v)]);
 assert.deepEqual(results.map(x=>x.status),['SUCCEEDED','SUCCEEDED']);
 assert.equal(v.ledger.length,1);
 assert.equal(v.invoice.amountRefundedMinor,2500);
});
test('retry resumes after an already-settled invoice without repeating ledger',async()=>{
 const v=harness({refundStatus:'SUCCEEDED',initialRefunded:2500,serializedFailures:1});
 const result=await run(v);
 assert.equal(result.status,'SUCCEEDED');
 assert.equal(v.txCount,2);
 assert.equal(v.ledger.length,0);
 assert.equal(v.invoice.amountRefundedMinor,2500);
});
