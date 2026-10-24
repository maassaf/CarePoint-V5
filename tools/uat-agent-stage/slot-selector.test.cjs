'use strict';
const assert=require('node:assert/strict');
const {eligibleSlots,overlap,imminentTelehealthSlots}=require('./slot-selector.cjs');
const {runSyntheticBookingStep}=require('./fixtures.cjs');
const base=Date.now()+48*3600000;
const start=new Date(base).toISOString(),end=new Date(base+30*60000).toISOString();
const s1={id:'slot-a',status:'OPEN',startsAt:start,endsAt:end,bookedCount:0,capacity:2};
const s2={...s1,id:'slot-b',startsAt:new Date(base+3600000).toISOString(),endsAt:new Date(base+5400000).toISOString()};
const s3={...s1,id:'slot-c',startsAt:new Date(base+7200000).toISOString(),endsAt:new Date(base+9000000).toISOString()};
const role=()=>Promise.resolve('test-token');
const candidate={id:'MED-T02'};
function baseCtx(){return {id:'abcd1000-1111-4222-8333-444455556666',prepareFixtures:true,passwords:{},appointments:{}};}
function fixtureMock({patient=[],professional=[],simulateRace=false,nonOverlap409=false,availableSlots}={}){
 const calls=[], slots=availableSlots??[s1,s2,s3];
 const http=async(url,opts={})=>{
  const method=opts.method||'GET';
  if(url.endsWith('/provider/services'))return {status:200,body:[{id:'service-1',name:'Cardiology UAT',active:true,currency:'SAR',modalities:[{modality:'TELEMEDICINE',active:true,priceMinor:15500}]}]};
  if(url.includes('/availability?'))return {status:200,body:slots};
  if(url.endsWith('/provider/appointments'))return {status:200,body:professional};
  if(url.endsWith('/bookings/me'))return {status:200,body:patient};
  if(url.endsWith('/bookings')&&method==='POST'){
    const payload=JSON.parse(opts.body);calls.push(payload);
    if(calls.length===1&&(simulateRace||nonOverlap409))return {status:409,body:{message:nonOverlap409?'The selected slot is not available.':'The selected time conflicts with another active appointment.'}};
    return {status:201,body:{id:'synthetic-uat-id',status:'REQUESTED'}};
  }
  throw Error('Unexpected '+method+' '+url);
 };
 return {http,calls};
}
async function run(){
 assert(overlap(s1,{startsAt:new Date(base-5000).toISOString(),endsAt:new Date(base+5000).toISOString()}));
 assert(!overlap(s1,{startsAt:end,endsAt:new Date(base+4000000).toISOString()}));
 const busy=[{id:'original-appointment',status:'CONFIRMED',startsAt:start,endsAt:new Date(base+45*60000).toISOString()}];
 assert.deepEqual(eligibleSlots([s1,s2,s3],busy,[]).map(x=>x.id),['slot-b','slot-c']);
 assert.deepEqual(eligibleSlots([s1,s2,s3],[],busy).map(x=>x.id),['slot-b','slot-c']);
 assert.deepEqual(eligibleSlots([s1,s2,s3],[{...busy[0],status:'CANCELLED'}],[]).map(x=>x.id),['slot-a','slot-b','slot-c']);
 const first=fixtureMock({patient:busy});
 const ctx=baseCtx();const step={action:'Elegir intervalo disponible'};
 const prep=await runSyntheticBookingStep({ctx,c:candidate,step,apiLogin:role,http:first.http});
 assert.equal(prep.status,'PASS');assert.equal(ctx.slotReservations[candidate.id],'slot-b');
 const created=await runSyntheticBookingStep({ctx,c:candidate,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:first.http});
 assert.equal(created.status,'PASS');assert.equal(first.calls.length,1);assert.equal(first.calls[0].slotId,'slot-b');
 const race=fixtureMock({simulateRace:true});
 const raced=await runSyntheticBookingStep({ctx:baseCtx(),c:candidate,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:race.http});
 assert.equal(raced.status,'PASS');assert.deepEqual(race.calls.map(x=>x.slotId),['slot-a','slot-b']);
 assert.notEqual(race.calls[0].idempotencyKey,race.calls[1].idempotencyKey);
 const other=fixtureMock({nonOverlap409:true});
 const blocked409=await runSyntheticBookingStep({ctx:baseCtx(),c:candidate,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:other.http});
 assert.equal(blocked409.status,'FAIL');assert.equal(other.calls.length,1);
 const allBusy=fixtureMock({patient:[{status:'REQUESTED',startsAt:start,endsAt:new Date(base+4*3600000).toISOString()}]});
 const safe=await runSyntheticBookingStep({ctx:baseCtx(),c:candidate,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:allBusy.http});
 assert.equal(safe.status,'BLOCKED');assert.equal(allBusy.calls.length,0);
 const now=Date.now();
 const closeSlot={...s1,id:'slot-live',startsAt:new Date(now+8*60000).toISOString(),endsAt:new Date(now+38*60000).toISOString()};
 assert.deepEqual(imminentTelehealthSlots([closeSlot],now).map(x=>x.id),['slot-live']);
 assert.deepEqual(imminentTelehealthSlots([{...closeSlot,startsAt:new Date(now+17*60000).toISOString()}],now),[]);
 assert.deepEqual(imminentTelehealthSlots([{...closeSlot,startsAt:new Date(now+2*60000).toISOString()}],now),[]);
 const live=fixtureMock({availableSlots:[closeSlot]});
 const liveCtx=baseCtx(),liveCase={id:'MED-T01'};
 const liveSelection=await runSyntheticBookingStep({ctx:liveCtx,c:liveCase,step:{action:'Elegir intervalo disponible'},apiLogin:role,http:live.http});
 assert.equal(liveSelection.status,'PASS');
 const liveBooking=await runSyntheticBookingStep({ctx:liveCtx,c:liveCase,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:live.http});
 assert.equal(liveBooking.status,'PASS');assert.equal(live.calls.length,1);
 const future=fixtureMock();
 const futureBlocked=await runSyntheticBookingStep({ctx:baseCtx(),c:liveCase,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:future.http});
 assert.equal(futureBlocked.status,'BLOCKED');
 assert.match(futureBlocked.detail,/No se ha creado cita ni intentado pago/);
 assert.equal(future.calls.length,0);
 const busyLive=fixtureMock({availableSlots:[closeSlot],patient:[{status:'REQUESTED',startsAt:closeSlot.startsAt,endsAt:closeSlot.endsAt}]});
 const busyBlocked=await runSyntheticBookingStep({ctx:baseCtx(),c:liveCase,step:{action:'Enviar solicitud inicial'},apiLogin:role,http:busyLive.http});
 assert.equal(busyBlocked.status,'BLOCKED');assert.equal(busyLive.calls.length,0);
 console.log(JSON.stringify({passed:7,scenarios:['half-open intervals','patient overlap','provider overlap','cancelled excluded','select non-overlapping slot','retry one race conflict','no retries on other errors','stop safely when all occupied']}));
}
run().catch(e=>{console.error(e);process.exitCode=1});
