import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const moduleSource=readFileSync(new URL(
 '../../../../services/api/src/modules/admin-finance/admin-finance.module.ts',import.meta.url),'utf8'
);
const engine=readFileSync(new URL(
 '../../../../services/api/src/modules/admin-finance/refund-reconciliation.engine.ts',import.meta.url),'utf8'
);
const start=moduleSource.indexOf('async refundReconciliation(principal: AuthPrincipal)');
const end=moduleSource.indexOf('async act(principal: AuthPrincipal',start);
assert.ok(start>=0&&end>start);
const implementation=moduleSource.slice(start,end);
const routeStart=moduleSource.indexOf('@Get("refund-reconciliation")');
const routeEnd=moduleSource.indexOf('@Post("actions")',routeStart);
assert.ok(routeStart>0&&routeEnd>routeStart);
test('route requires both financial permissions and existing Admin role',()=>{
 assert.match(moduleSource.slice(routeStart-100,routeStart),/RequirePermissions\("FINANCE_OPERATE", "REVENUE_CYCLE_OPERATE"\)/);
 assert.match(moduleSource.slice(routeStart,routeEnd),/this\.finance\.refundReconciliation\(principal\)/);
 assert.match(implementation,/this\.requireAdmin\(principal\)/);
});
test('queue queries only PENDING refunds in oldest-first order with cap',()=>{
 assert.match(implementation,/status: "PENDING"/);
 assert.match(implementation,/orderBy: \[\{ createdAt: "asc" \}, \{ id: "asc" \}\]/);
 assert.match(implementation,/take: MAX_QUEUE/);
 assert.match(implementation,/totalPending > pending\.length/);
});
test('queue detects ledger and invoice anomalies using read-only queries',()=>{
 assert.match(implementation,/paymentRefund\.findMany/);
 assert.match(implementation,/paymentRefund\.count/);
 assert.match(implementation,/providerLedgerEntry\.findMany/);
 assert.match(implementation,/invoice\.findMany/);
 assert.match(implementation,/classifyPendingRefund/);
 assert.doesNotMatch(implementation,/\.(create|update|updateMany|delete|deleteMany|upsert)\(/);
});
test('queue does not execute or retry PSP refund requests',()=>{
 assert.doesNotMatch(implementation,/(this\.payments\.|billing\.refundPayment|refreshPaymentIntent|fetch\(|https?:\/\/)/);
 assert.doesNotMatch(implementation,/\$transaction|audit\.write/);
 assert.match(implementation,/readOnly: true/);
});
test('response exposes operational references but no patient or payment token secrets',()=>{
 assert.match(implementation,/gatewayReferenceRecorded: Boolean\(refund\.gatewayRefundRef\)/);
 assert.doesNotMatch(implementation,/patientId: refund\./);
 assert.doesNotMatch(implementation,/idempotencyKey: refund\./);
 const publicProjection=implementation.slice(
   implementation.indexOf('rows: pending.map('),implementation.indexOf('...classifyPendingRefund('));
 assert.doesNotMatch(publicProjection,/gatewayRefundRef: refund\.gatewayRefundRef/);
});
test('classifier is explicit about operator verification rather than automatic success',()=>{
 assert.match(engine,/VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT/);
 assert.doesNotMatch(engine,/markPaid|markSucceeded|settleSuccessfulRefund|payments\.refund/);
});
