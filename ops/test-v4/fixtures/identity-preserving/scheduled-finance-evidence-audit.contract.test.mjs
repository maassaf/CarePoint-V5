import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./audit-scheduled-care-clearance-isolated.mjs',import.meta.url),'utf8');
test('aggregated finance UAT auditor is restricted to distinct synthetic working DB',()=>{
 assert.match(source,/carepoint_v4_uat_20261012/);
 assert.match(source,/CAREPOINT_PRIVATE_PILOT_DATA_MODE/);
 assert.match(source,/synthetic-only/);
 assert.match(source,/CAREPOINT_UAT_FINANCIAL_AUDIT_CONFIRM/);
 assert.match(source,/READ_ONLY_SYNTHETIC_COUNTS/);
});
test('finance UAT auditor uses the actual decision policy not a shadow implementation',()=>{
 assert.match(source,/decideScheduledCareFinancialClearance/);
 assert.match(source,/pricingSnapshot\.findMany/);
 assert.match(source,/invoice\.findMany/);
 assert.match(source,/paymentReceipt\.findMany/);
 assert.match(source,/insuranceEligibilityCheck\.findMany/);
 assert.match(source,/priorAuthorization\.findMany/);
 assert.match(source,/insuranceCoverage\.findMany/);
});
test('finance UAT auditor only aggregates clinic and home without exposing records',()=>{
 assert.match(source,/const modalities=\['CLINIC','HOME_VISIT'\]/);
 assert.match(source,/READ_ONLY_FINANCIAL_CLEARANCE/);
 assert.match(source,/Object\.entries/);
 assert.doesNotMatch(source,/console\.log\([^)]*(?:email|password|patientId|providerId|policyNumber|secret|accessToken)/i);
});
test('impact auditor counts pending refunds before financial clearance',()=>{
 assert.match(source,/paymentRefund\.groupBy/);
 assert.match(source,/status:'PENDING'/);
 assert.match(source,/pendingRefundMap/);
 assert.match(source,/pendingRefundCount/);
});

test('audit path remains read-only and never alters active payment or medical records',()=>{
 const mutationPattern=/\.(?:create|createMany|update|updateMany|upsert|delete|deleteMany|executeRaw|queryRawUnsafe)\s*\(/;
 assert.doesNotMatch(source,mutationPattern);
 assert.doesNotMatch(source,/carepoint_v4_test|carepoint-v4-test-postgres-1/);
});
