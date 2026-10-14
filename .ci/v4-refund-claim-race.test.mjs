import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
// Execute the unchanged production method body; fake only persistence and PSP boundaries.
const source=readFileSync(new URL('../services/api/src/modules/billing/billing.service.ts',import.meta.url),'utf8');
const start=source.indexOf('  async refundPayment(');const end=source.indexOf('  async professionalDashboard(',start);assert.ok(start>=0&&end>start);
const method=source.slice(start,end);const body=method.slice(method.indexOf('{')+1,method.lastIndexOf('}'));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
class ConflictException extends Error{getStatus(){return 409;}}
class KnownError extends Error{constructor(code){super('Synthetic database constraint');this.code=code;}}
const run=new AsyncFunction('principal','paymentIntentId','input','ConflictException',body);
const input={idempotencyKey:'test-refund-key-0001',amountMinor:100,reason:'Synthetic test'};
function harness({failure,otherIntent=false,missing=false,duplicate=false}={}){
 let row=duplicate?{id:'refund-1',paymentIntentId:'intent-1',status:'PENDING'}:null;let queries=0,creates=0,gateway=0,audits=0;let release;const barrier=new Promise(r=>release=r);
 const intent={id:'intent-1',invoiceId:'invoice-1',providerId:'provider-1',status:'SUCCEEDED',gatewayIntentRef:'synthetic-reference',amountMinor:100,currency:'USD'};
 const service={prisma:{paymentIntent:{findUnique:async()=>intent},paymentRefund:{findUnique:async()=>{queries++;if(duplicate)return{...row};if(failure)return queries===1?null:missing?null:{id:'refund-1',paymentIntentId:otherIntent?'other-intent':'intent-1',status:'PENDING'};if(queries<=2){if(queries===2)release();await barrier;return null;}return{...row};},findMany:async()=>[],create:async({data})=>{creates++;if(failure)throw failure;if(row)throw new KnownError('P2002');row={id:'refund-1',...data};return{...row};}}},audit:{write:async()=>{audits++;}},payments:{refund:async()=>{gateway++;await Promise.resolve();return{status:'SUCCEEDED',reference:'synthetic-refund'};}},requireRefundAuthority:async()=>{},idempotencyKey:x=>x,isPrismaError:(error,code)=>error instanceof KnownError&&error.code===code,settleSuccessfulRefund:async()=>{row={...row,status:'SUCCEEDED'};return{...row};}};
 return{call:()=>run.call(service,{accountId:'actor-1'},'intent-1',input,ConflictException),get gateway(){return gateway},get creates(){return creates},get audits(){return audits},get queries(){return queries}};
}
test('same-key concurrent claim reuses winner and calls PSP only once',async()=>{const h=harness();const result=await Promise.all([h.call(),h.call()]);assert.equal(new Set(result.map(x=>x.id)).size,1);assert.ok(result.every(x=>['PENDING','SUCCEEDED'].includes(x.status)));assert.equal(h.creates,2);assert.equal(h.gateway,1);assert.equal(h.audits,1);});
test('a collided key belonging to another intent remains a conflict',async()=>{const h=harness({failure:new KnownError('P2002'),otherIntent:true});await assert.rejects(h.call(),e=>e.getStatus?.()===409);assert.equal(h.gateway,0);});
test('an unrelated unique failure with no winning key is rethrown',async()=>{const failure=new KnownError('P2002');const h=harness({failure,missing:true});await assert.rejects(h.call(),e=>e===failure);assert.equal(h.gateway,0);});
test('non-unique database errors are not swallowed or sent to PSP',async()=>{const failure=new KnownError('P2034');const h=harness({failure});await assert.rejects(h.call(),e=>e===failure);assert.equal(h.gateway,0);assert.equal(h.queries,1);});
test('a pre-existing duplicate keeps its original fast path',async()=>{const h=harness({duplicate:true});assert.equal((await h.call()).id,'refund-1');assert.equal(h.gateway,0);assert.equal(h.creates,0);});
