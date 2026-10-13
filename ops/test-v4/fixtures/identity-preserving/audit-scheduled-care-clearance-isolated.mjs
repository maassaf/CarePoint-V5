import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import {decideScheduledCareFinancialClearance as decide} from
 '../../../../services/api/src/modules/telehealth/telehealth-financial-clearance.engine.ts';

/** Aggregated read-only evidence; do not print IDs, names, insurance policy data, amounts or passwords. */
const env=process.env;
assert.equal(new URL(env.DATABASE_URL??'postgresql://x:x@localhost/denied').pathname.slice(1),'carepoint_v4_uat_20261012');
assert.equal(env.CAREPOINT_PRIVATE_PILOT,'true');
assert.equal(env.CAREPOINT_PRIVATE_PILOT_DATA_MODE,'synthetic-only');
assert.equal(env.CAREPOINT_UAT_FINANCIAL_AUDIT_CONFIRM,'READ_ONLY_SYNTHETIC_COUNTS');
const prisma=new PrismaClient();
const modalities=['CLINIC','HOME_VISIT'];
(async()=>{
 const appointments=await prisma.appointment.findMany({
  where:{modality:{in:modalities},status:'CONFIRMED'},
  select:{id:true,patientId:true,providerId:true,serviceId:true,modality:true,status:true}
 });
 assert.ok(appointments.length>0);
 const ids=appointments.map(a=>a.id);
 const [invoices,snapshots,eligibilities,authorizations]=await Promise.all([
  prisma.invoice.findMany({where:{appointmentId:{in:ids}}}),
  prisma.pricingSnapshot.findMany({where:{appointmentId:{in:ids}}}),
  prisma.insuranceEligibilityCheck.findMany({where:{appointmentId:{in:ids}},orderBy:[{checkedAt:'desc'},{createdAt:'desc'}]}),
  prisma.priorAuthorization.findMany({where:{appointmentId:{in:ids}},orderBy:[{createdAt:'desc'}]}),
 ]);
 const invoiceIds=invoices.map(row=>row.id);
 const [receipts, pendingRefunds]=await Promise.all([
  prisma.paymentReceipt.findMany({
   where:{invoiceId:{in:invoiceIds}},
   select:{invoiceId:true,patientId:true,providerId:true,amountMinor:true,currency:true}
  }),
  prisma.paymentRefund.groupBy({
   by:['invoiceId'],where:{invoiceId:{in:invoiceIds},status:'PENDING'},
   _count:{_all:true},
  }),
 ]);
 const coveredIds=eligibilities.map(row=>row.coverageId);
 const coverage=await prisma.insuranceCoverage.findMany({where:{id:{in:coveredIds}}});
 const pendingRefundMap=new Map(pendingRefunds.map(r=>[r.invoiceId,r._count._all]));
 const invoiceMap=new Map(invoices.map(r=>[r.appointmentId,r]));
 const snapshotMap=new Map(snapshots.map(r=>[r.appointmentId,r]));
 const eligibilityMap=new Map();
 for(const row of eligibilities)if(!eligibilityMap.has(row.appointmentId))eligibilityMap.set(row.appointmentId,row);
 const authMap=new Map();
 for(const row of authorizations){
  const key=row.appointmentId+':'+row.coverageId;
  if(!authMap.has(key))authMap.set(key,row);
 }
 const covMap=new Map(coverage.map(r=>[r.id,r]));
 const receiptMap=new Map();
 for(const r of receipts){
  const arr=receiptMap.get(r.invoiceId)??[];
  arr.push(r);receiptMap.set(r.invoiceId,arr);
 }
 const results={CLINIC:{},HOME_VISIT:{}};
 let total=0,cleared=0;
 for(const a of appointments){
  const invoice=invoiceMap.get(a.id)??null;
  const eligibility=eligibilityMap.get(a.id)??null;
  const evidence={
   appointment:a,
   invoice,
   snapshot:snapshotMap.get(a.id)??null,
   receipts:receiptMap.get(invoice?.id)??[],
   pendingRefundCount:pendingRefundMap.get(invoice?.id)??0,
   eligibility,
   coverage:eligibility?covMap.get(eligibility.coverageId)??null:null,
   authorization:eligibility?authMap.get(a.id+':'+eligibility.coverageId)??null:null,
   now:new Date(),
  };
  const result=decide(evidence);
  if(result.cleared)cleared++;
  results[a.modality][result.reason]=(results[a.modality][result.reason]??0)+1;
  total++;
 }
 for(const modality of modalities){
  const count=Object.values(results[modality]).reduce((a,b)=>a+b,0);
  console.log('READ_ONLY_FINANCIAL_CLEARANCE',modality,'confirmed',count,
   'reasons',JSON.stringify(results[modality]));
 }
 assert.equal(total,appointments.length);
 assert.equal(Object.values(results).flatMap(Object.entries).reduce((sum,[,n])=>sum+n,0),total);
 console.log('RESULT PRIVATE_UAT_SCHEDULED_CLEARANCE','TOTAL',total,'CLEARED',cleared,'NOT_CLEARED',total-cleared);
})().catch(e=>{console.error('FAIL PRIVATE_UAT_SCHEDULED_CLEARANCE',e.name,String(e.message).slice(0,160));process.exitCode=1})
 .finally(()=>prisma.$disconnect());
