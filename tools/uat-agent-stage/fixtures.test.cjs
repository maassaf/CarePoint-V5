'use strict';
const assert=require('node:assert/strict');
const {runSyntheticBookingStep}=require('./fixtures.cjs');
const future=new Date(Date.now()+8*60000).toISOString();
async function run(initial='REQUESTED',brokenReceipt=false){
 const ctx={id:'eeee0000-1111-4222-8333-444455556666',prepareFixtures:true,accounts:{},appointments:{}};
 const c={id:'MED-T01'},calls=[];let paid=false;
 const base={id:'test-appt-id',status:initial};
 const http=async(url,opts={})=>{
  const method=opts.method||'GET'; calls.push(method+' '+url.split('/api/v1/')[1]?.split('?')[0]);
  if(url.endsWith('/provider/services'))return {status:200,body:[{id:'service-1',name:'Test consultation',active:true,currency:'SAR',modalities:[{modality:'TELEMEDICINE',active:true,priceMinor:15500}]}]};
  if(url.includes('/availability?'))return {status:200,body:[{id:'slot-1',status:'OPEN',startsAt:future,endsAt:new Date(Date.parse(future)+1800000).toISOString(),bookedCount:0,capacity:2}]};
  if(url.endsWith('/provider/appointments'))return {status:200,body:[]};
  if(url.endsWith('/bookings/me'))return {status:200,body:calls.some(x=>x==='POST bookings')?[{...base,status:paid?'CONFIRMED':initial}]:[]};
  if(url.endsWith('/bookings')&&method==='POST')return {status:201,body:base};
  if(url.endsWith('/billing/me'))return {status:200,body:{
   invoices:[{id:'test-invoice-1',appointmentId:base.id,amountPaidMinor:paid?15500:0,balanceDueMinor:paid?0:15500,currency:'SAR'}],
   paymentIntents:paid?[{id:'test-intent-1',invoiceId:'test-invoice-1',status:'SUCCEEDED',amountMinor:15500}]:[],
   receipts:paid?[{id:'test-receipt-1',invoiceId:'test-invoice-1',paymentIntentId:'test-intent-1',amountMinor:brokenReceipt?15501:15500,currency:'SAR'}]:[]
  }};
  if(url.includes('/telehealth/appointments/'))return {status:200,body:{financialClearance:{cleared:false,reason:'PAYMENT_REQUIRED'},canJoin:false}};
  if(url.includes('/payment-intents')&&method==='POST'){paid=true;return {status:201,body:{id:'test-intent-1',invoiceId:'test-invoice-1',amountMinor:15500,status:'SUCCEEDED'}}}
  throw Error('Unexpected '+method+' '+url);
 };
 const login=async role=>role+'-test-token';
 const names=['Localizar al profesional y servicio adecuado','Elegir intervalo disponible','Enviar solicitud inicial','Localizar la nueva factura','Generar intento por importe exacto de factura','Actualizar estado de cita después del evento financiero'];
 const statuses=[];
 for(const action of names){const r=await runSyntheticBookingStep({ctx,c,step:{action},apiLogin:login,http});statuses.push(r.status)}
 return {ctx,calls,statuses};
}
async function test(){
 const nominal=await run();
 assert.deepEqual(nominal.statuses,['BLOCKED','PASS','PASS','PASS','PASS','PASS']);
 assert.equal(nominal.ctx.bookingInitialStatus['MED-T01'],'REQUESTED');
 assert.deepEqual(nominal.ctx.financialBeforePayment['MED-T01'],{cleared:false,canJoin:false,reason:'PAYMENT_REQUIRED'});
 assert.equal(nominal.ctx.paymentReceipts['MED-T01'].amountMinor,15500);
 const legacy=await run('CONFIRMED');
 assert.deepEqual(legacy.statuses,['BLOCKED','PASS','FAIL','PASS','PASS','FAIL']);
 const mismatch=await run('REQUESTED',true);
 assert.deepEqual(mismatch.statuses,['BLOCKED','PASS','PASS','PASS','FAIL','PASS']);
 const noWrite={id:'MED-T01'},ctxRO={id:nominal.ctx.id,prepareFixtures:false,appointments:{}};
 const unexecuted=await runSyntheticBookingStep({ctx:ctxRO,c:noWrite,step:{action:'Enviar solicitud inicial'},apiLogin:async()=>null,http:async()=>{throw Error('Unexpected write')}});
 assert.equal(unexecuted.status,'BLOCKED');
 const existing={id:'MED-T01'};
 const seeded={id:nominal.ctx.id,prepareFixtures:true,appointments:{'MED-T01':'test-appt-id'},seededAppointments:{'MED-T01':'test-appt-id'}};
 const notCalled=async()=>{throw Error('MUST NOT CALL API for seeded create/payment')};
 const reuseBooking=await runSyntheticBookingStep({ctx:seeded,c:existing,step:{action:'Enviar solicitud inicial'},apiLogin:notCalled,http:notCalled});
 const reusePayment=await runSyntheticBookingStep({ctx:seeded,c:existing,step:{action:'Generar intento por importe exacto de factura'},apiLogin:notCalled,http:notCalled});
 assert.equal(reuseBooking.status,'BLOCKED');assert.equal(reusePayment.status,'BLOCKED');

 console.log('PASS nominal lifecycle, prepayment denial, receipt reconciliation, legacy premature CONFIRMED regression, receipt mismatch, read-only opt-out');
}
test().catch(e=>{console.error(e);process.exit(1)});
