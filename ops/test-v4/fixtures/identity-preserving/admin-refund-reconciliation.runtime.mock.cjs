const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const Module=require('node:module');

const sourcePath='/app/services/api/src/modules/admin-finance/admin-finance.module.ts';
const originalLoad=Module._load;
Module._extensions['.ts']=(mod,file)=>{
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{
  fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,
   module:ts.ModuleKind.CommonJS,esModuleInterop:true,
   experimentalDecorators:true,emitDecoratorMetadata:false}
 });
 mod._compile(js.outputText,file);
};
Module._load=function(id,parent,isMain){
 if(id==='../../infrastructure/audit/audit.service')return{DatabaseAuditService:class{}};
 if(id==='../../infrastructure/prisma/prisma.module')return{PrismaService:class{}};
 if(id==='../../security/api-security.module')return{
  CurrentPrincipal:()=>()=>{},RequirePermissions:()=>()=>{}
 };
 if(id==='../billing/billing.module')return{BillingModule:class{}};
 if(id==='../billing/billing.service')return{BillingService:class{}};
 if(id==='../claims/claims.module')return{ClaimsModule:class{}};
 if(id==='../claims/claims.service')return{ClaimsService:class{}};
 return originalLoad.apply(this,arguments);
};
let AdminFinanceService;
try{
 const original=fs.readFileSync(sourcePath,'utf8');
 const source=original.replace('class AdminFinanceService {','export class AdminFinanceService {');
 assert.notEqual(source,original,'test must expose exact original class');
 const compiled=ts.transpileModule(source,{
  fileName:sourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,
   module:ts.ModuleKind.CommonJS,experimentalDecorators:true,
   emitDecoratorMetadata:false,esModuleInterop:true}
 });
 const mod=new Module(sourcePath,module);
 mod.filename=sourcePath;
 mod.paths=Module._nodeModulePaths('/app/services/api/src/modules/admin-finance');
 mod._compile(compiled.outputText,sourcePath);
 AdminFinanceService=mod.exports.AdminFinanceService;
}finally{Module._load=originalLoad;}
assert.equal(typeof AdminFinanceService,'function');

function harness(options={}){
 const current=new Date('2026-10-13T19:55:00Z');
 const old=new Date('2026-10-13T18:00:00Z');
 const pending=options.pending??[
  {id:'r-1',invoiceId:'i-1',paymentIntentId:'p-1',providerId:'prov-1',
   amountMinor:2500,currency:'USD',gatewayRefundRef:'mock-ref',createdAt:current,updatedAt:current},
  {id:'r-2',invoiceId:'i-2',paymentIntentId:'p-2',providerId:'prov-2',
   amountMinor:1300,currency:'USD',gatewayRefundRef:null,createdAt:old,updatedAt:old},
 ];
 const ledgers=options.ledgers??[{refundId:'r-2'}];
 const invoices=options.invoices??[
  {id:'i-1',status:'PAID'}, {id:'i-2',status:'REFUNDED'}
 ];
 const reads=[];
 const disallow=()=>{throw Error('NO_DATABASE_WRITES_OR_EXTERNAL_PAYMENT_ALLOWED')};
 const strict=(name,result)=>async(arg)=>{reads.push([name,arg]);return result};
 const prisma={
  paymentRefund:{findMany:strict('paymentRefund.findMany',pending),
   count:strict('paymentRefund.count',options.total??pending.length)},
  providerLedgerEntry:{findMany:strict('providerLedgerEntry.findMany',ledgers)},
  invoice:{findMany:strict('invoice.findMany',invoices)},
  $transaction:disallow,
 };
 const service=new AdminFinanceService(
  prisma,
  {refundPayment:disallow,refreshPaymentIntent:disallow},
  {refreshClaim:disallow},
  {write:disallow}
 );
 return{service,reads};
}
const ADMIN={role:'ADMIN',accountId:'synthetic-admin'};
test('read-only Admin queue returns expected pending triage and no raw provider secrets',async()=>{
 const h=harness();
 const result=await h.service.refundReconciliation(ADMIN);
 assert.equal(result.readOnly,true);
 assert.equal(result.totalPending,2);
 assert.equal(result.returnedCount,2);
 assert.equal(result.hasMore,false);
 assert.equal(result.rows.length,2);
 assert.equal(result.rows[0].gatewayReferenceRecorded,true);
 assert.equal(result.rows[0].requiresReview,false);
 assert.equal(result.rows[1].gatewayReferenceRecorded,false);
 assert.equal(result.rows[1].requiresReview,true);
 assert.ok(result.rows[1].flags.includes('REFUND_LEDGER_WHILE_PENDING'));
 assert.ok(result.rows[1].flags.includes('INVOICE_REFUNDED_WHILE_PENDING'));
 assert.ok(result.rows[1].flags.includes('PENDING_OVER_30_MINUTES'));
 assert.ok(result.rows.every(x=>x.nextAction==='VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT'));
 assert.ok(result.rows.every(x=>!Object.hasOwn(x,'gatewayRefundRef')));
 assert.ok(result.rows.every(x=>!Object.hasOwn(x,'idempotencyKey')));
 assert.equal(h.reads.length,4);
});
test('patient cannot access finance reconciler',async()=>{
 const h=harness();
 await assert.rejects(()=>h.service.refundReconciliation({role:'PATIENT',accountId:'synthetic-patient'}),
  error=>error.getStatus?.()===403);
 assert.equal(h.reads.length,0);
});
test('doctor cannot access global refund queue',async()=>{
 const h=harness();
 await assert.rejects(()=>h.service.refundReconciliation({role:'DOCTOR',accountId:'synthetic-doctor'}),
  error=>error.getStatus?.()===403);
 assert.equal(h.reads.length,0);
});
test('empty pending queue performs bounded read-only lookup',async()=>{
 const h=harness({pending:[],ledgers:[],invoices:[],total:0});
 const data=await h.service.refundReconciliation(ADMIN);
 assert.equal(data.totalPending,0);
 assert.equal(data.rows.length,0);
 assert.equal(data.hasMore,false);
 assert.equal(h.reads.length,4);
});
test('large pending count exposes pagination warning rather than false completeness',async()=>{
 const h=harness({total:350});
 const data=await h.service.refundReconciliation(ADMIN);
 assert.equal(data.hasMore,true);
 assert.equal(data.totalPending,350);
 assert.equal(data.returnedCount,2);
});
test('read-only queries are exact PENDING and sorted oldest first',async()=>{
 const h=harness();
 await h.service.refundReconciliation(ADMIN);
 assert.deepEqual(h.reads[0][1].where,{status:'PENDING'});
 assert.deepEqual(h.reads[0][1].orderBy,[{createdAt:'asc'},{id:'asc'}]);
 assert.equal(h.reads[0][1].take,250);
 assert.deepEqual(h.reads[1][1].where,{status:'PENDING'});
});
