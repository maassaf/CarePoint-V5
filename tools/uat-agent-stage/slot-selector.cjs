'use strict';
// Exclusion constraints in CarePoint V4 apply to the same patient and to the
// same professional, even when appointments belong to DIFFERENT services/slots.
// [start,end) semantics match PostgreSQL tsrange overlap.
const ACTIVE=new Set(['REQUESTED','CONFIRMED']);
function overlap(a,b){
 const aStart=Date.parse(a?.startsAt),aEnd=Date.parse(a?.endsAt);
 const bStart=Date.parse(b?.startsAt),bEnd=Date.parse(b?.endsAt);
 if(![aStart,aEnd,bStart,bEnd].every(Number.isFinite))return true;
 return aStart<bEnd&&bStart<aEnd;
}
function eligibleSlots(slots,patient,provider,reserved=[],rejected=[],options={}){
 if(!Array.isArray(slots)||!Array.isArray(patient)||!Array.isArray(provider))throw Error('Slot eligibility requires arrays');
 const excluded=new Set([...reserved,...rejected]);
 const active=x=>x&&ACTIVE.has(x.status);
 const patientActive=patient.filter(active),providerActive=provider.filter(active);
 const lead=options.minLeadMs===undefined?20*60000:options.minLeadMs;
 if(!Number.isSafeInteger(lead)||lead<0||lead>60*60000)throw Error('Invalid slot lead time');
 const now=(options.nowMs??Date.now())+lead;
 return slots.filter(slot=>slot?.status==='OPEN'&&Date.parse(slot.startsAt)>now&&
  Date.parse(slot.endsAt)>Date.parse(slot.startsAt)&&
  Number(slot.bookedCount)<Number(slot.capacity)&&
  !excluded.has(slot.id)&&
  !patientActive.some(x=>overlap(slot,x))&&
  !providerActive.some(x=>overlap(slot,x))
 ).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt));
}
// MED-T01 is a same-run VIDEO+payment+doctor/audit certification, not a
// future appointment smoke. Do not create synthetic bookings that cannot
// reach LiveKit in the same run. Backend join opens 15 minutes before start.
function imminentTelehealthSlots(slots, nowMs=Date.now()){
 if(!Array.isArray(slots))throw Error('Expected eligible slots array');
 const min=nowMs+4*60000, max=nowMs+12*60000;
 return slots.filter(s=>Number.isFinite(Date.parse(s.startsAt)) &&
  Date.parse(s.startsAt)>=min && Date.parse(s.startsAt)<=max &&
  Date.parse(s.endsAt)>nowMs+20*60000);
}
// Copay UAT has a separate authenticated clinical phase. Do not choose
// imminent appointment slots that cannot accommodate both phases.
function copayClinicalReadySlots(slots,nowMs=Date.now()){
 if(!Array.isArray(slots))throw Error('Expected copay slots');
 const earliest=nowMs+90*60000,latest=nowMs+36*60*60000;
 return slots.filter(s=>{
  const start=Date.parse(s?.startsAt),end=Date.parse(s?.endsAt);
  return Number.isFinite(start)&&Number.isFinite(end)&&start>=earliest&&start<=latest&&end>start;
 });
}
module.exports={eligibleSlots,overlap,imminentTelehealthSlots,copayClinicalReadySlots};
