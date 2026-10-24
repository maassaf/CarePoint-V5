'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
process.env.CAREPOINT_API_URL='http://carepoint-v4-test-api-1:4200/api/v1';
const {runSyntheticBookingStep}=require('./fixtures.cjs');

const service=(modality)=>({id:'service-uat-1',name:'Synthetic care service',active:true,currency:'SAR',
 modalities:[{modality,active:true,priceMinor:15500}]});

test('OTH-H01 discovers HOME_VISIT without booking, and refuses booking with missing verified location',async()=>{
 const ctx={prepareFixtures:true,appointments:{},candidates:{}};
 const calls=[];
 const http=async(url,options)=>{
  calls.push({url,method:options?.method||'GET'});
  return {status:200,body:{items:[service('HOME_VISIT')]}};
 };
 const apiLogin=async()=> 'synthetic-test-token';
 const caseRow={id:'OTH-H01'};
 const lookup=await runSyntheticBookingStep({ctx,c:caseRow,
  step:{action:'Localizar al profesional adecuado'},apiLogin,http});
 assert.equal(lookup.status,'BLOCKED');
 assert.match(lookup.detail,/CATÁLOGO COMPROBADO/);
 assert.equal(ctx.candidates['OTH-H01'].modality,'HOME_VISIT');
 assert.deepEqual(calls.map(x=>x.method),['GET']);
 const attempted=await runSyntheticBookingStep({ctx,c:caseRow,
  step:{action:'Enviar solicitud inicial'},apiLogin,http});
 assert.equal(attempted.status,'BLOCKED');
 assert.match(attempted.detail,/dirección sintética/);
 assert.equal(calls.length,1,'No post/payment/booking call was attempted');
});

test('OTH-I01 resolves to a clinic service belonging to OTHER_PROVIDER',async()=>{
 const ctx={prepareFixtures:false,candidates:{}};
 const roles=[];
 const observed=[];
 const result=await runSyntheticBookingStep({ctx,c:{id:'OTH-I01'},
  step:{action:'Localizar al profesional adecuado'},
  apiLogin:async role=>{roles.push(role);return 'synthetic-test-token';},
  http:async url=>{observed.push(url);return{status:200,body:{items:[service('CLINIC')]}};}});
 assert.equal(result.status,'BLOCKED');
 assert.equal(ctx.candidates['OTH-I01'].modality,'CLINIC');
 assert.deepEqual(roles,['provider']);
 assert.equal(observed.length,1);
});
