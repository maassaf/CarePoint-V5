import {test} from 'node:test';import assert from 'node:assert/strict';
import {observeResponse} from './v4-clinical-observation.mjs';
test('records only transport status and known payment state',()=>assert.deepEqual(observeResponse('POST','/provider/finance/payment-intents/123/refunds',201,{status:'PENDING'}),{method:'POST',category:'provider-finance',httpStatus:201,state:'PENDING'}));
test('never includes token, arbitrary status, UUID or body text',()=>{const value=observeResponse('POST','/iam/secret-path-token',500,{status:'secret-token',accessToken:'secret-token',message:'private-note'});assert.deepEqual(value,{method:'POST',category:'iam',httpStatus:500,state:null});assert.ok(!JSON.stringify(value).includes('secret'));});
test('unknown endpoint and invalid HTTP values cannot expose arbitrary text',()=>assert.deepEqual(observeResponse('secret-method','/secret-path',0,{status:'SUCCEEDED'}),{method:'OTHER',category:'other',httpStatus:null,state:'SUCCEEDED'}));
