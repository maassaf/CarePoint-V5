import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyPendingRefund as classify } from
  '../../../../services/api/src/modules/admin-finance/refund-reconciliation.engine.ts';

const now = new Date('2026-10-13T20:00:00.000Z');
const sample = {
  createdAt: new Date('2026-10-13T19:50:00.000Z'),
  updatedAt: new Date('2026-10-13T19:50:00.000Z'),
  gatewayRefundRef: 'mock-provider-ref',
  invoiceStatus: 'PAID',
  ledgerCount: 0,
};

test('fresh pending refund with PSP reference still requires outcome verification',()=>{
 const result=classify(sample,now);
 assert.equal(result.requiresReview,false);
 assert.deepEqual(result.flags,[]);
 assert.equal(result.nextAction,'VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT');
});
test('provider reference not recorded requires attention; never mark paid',()=>{
 const result=classify({...sample,gatewayRefundRef:null},now);
 assert.equal(result.requiresReview,true);
 assert.ok(result.flags.includes('PSP_REFERENCE_MISSING'));
 assert.equal(result.nextAction,'VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT');
});
test('pending refund older than 30 minutes is flagged',()=>{
 const result=classify({...sample,createdAt:new Date('2026-10-13T19:20:00Z')},now);
 assert.deepEqual(result.flags,['PENDING_OVER_30_MINUTES']);
});
test('exact threshold does not flag as overdue',()=>{
 const result=classify({...sample,createdAt:new Date('2026-10-13T19:30:00Z')},now);
 assert.deepEqual(result.flags,[]);
});
test('pending refund with refund ledger is anomalous',()=>{
 const result=classify({...sample,ledgerCount:1},now);
 assert.ok(result.flags.includes('REFUND_LEDGER_WHILE_PENDING'));
 assert.equal(result.requiresReview,true);
});
test('pending refund and refunded invoice is anomalous',()=>{
 const result=classify({...sample,invoiceStatus:'REFUNDED'},now);
 assert.ok(result.flags.includes('INVOICE_REFUNDED_WHILE_PENDING'));
});
test('multiple anomalies are retained for one pending refund',()=>{
 const result=classify({...sample,ledgerCount:2,gatewayRefundRef:null,
  invoiceStatus:'REFUNDED',createdAt:new Date('2026-10-13T18:00:00Z')},now);
 assert.deepEqual(result.flags,[
  'PSP_REFERENCE_MISSING',
  'REFUND_LEDGER_WHILE_PENDING',
  'INVOICE_REFUNDED_WHILE_PENDING',
  'PENDING_OVER_30_MINUTES'
 ]);
 assert.equal(result.requiresReview,true);
});
test('classifier is deterministic and does not mutate its evidence',()=>{
 const evidence=Object.freeze({...sample});
 const first=classify(evidence,now);
 const second=classify(evidence,now);
 assert.deepEqual(first,second);
 assert.deepEqual(evidence,sample);
});

test('missing invoice is an actionable reconciliation anomaly',()=>{
 const result=classify({...sample,invoiceStatus:null},now);
 assert.equal(result.requiresReview,true);
 assert.ok(result.flags.includes('INVOICE_NOT_FOUND'));
 assert.equal(result.nextAction,'VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT');
});
