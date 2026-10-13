import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const service=readFileSync(
 new URL('../../../../services/api/src/modules/billing/billing.service.ts',import.meta.url),'utf8'
);
const start=service.indexOf('private async settleSuccessfulRefund(');
const end=service.indexOf('private async settlePaidPayout(',start);
assert.ok(start>=0&&end>start);
const refund=service.slice(start,end);

test('refund retries only bounded serializable conflicts, no infinite recovery loop',()=>{
 assert.match(refund,/for \(let attempt = 1; attempt <= FINANCIAL_RETRIES; attempt \+= 1\)/);
 assert.match(refund,/isolationLevel: Prisma.TransactionIsolationLevel.Serializable/);
 assert.match(refund,/if \(!this\.isPrismaError\(error, "P2034"\)\) throw error/);
 assert.match(refund,/if \(attempt === FINANCIAL_RETRIES\)/);
 assert.match(service,/const FINANCIAL_RETRIES = 3/);
});
test('refund whole-transaction replay owns claim, invoice, negative ledger and return',()=>{
 const iTransaction=refund.indexOf('this.prisma.$transaction(async (tx)');
 const iClaim=refund.indexOf('tx.paymentRefund.updateMany(');
 const iInvoice=refund.indexOf('tx.invoice.update(');
 const iLedger=refund.indexOf('tx.providerLedgerEntry.create(');
 const iReturn=refund.indexOf('tx.paymentRefund.findUniqueOrThrow(',iLedger);
 assert.ok(iTransaction>=0&&iTransaction<iClaim&&iClaim<iInvoice&&iInvoice<iLedger&&iLedger<iReturn);
 assert.match(refund,/type: "REFUND"/);
 assert.match(refund,/amountMinor: -refund\.amountMinor/);
});
test('already succeeded refund is idempotently returned without new invoice changes',()=>{
 const iStatus=refund.indexOf('refund.status === "SUCCEEDED"');
 const iClaim=refund.indexOf('tx.paymentRefund.updateMany(');
 assert.ok(iStatus>0&&iStatus<iClaim);
 assert.match(refund,/if \(claim\.count !== 1\) return tx\.paymentRefund\.findUniqueOrThrow/);
});
test('refund conflict failure is explicit, not masked as successful payment',()=>{
 assert.match(refund,/new ConflictException\("Refund settlement could not complete because of concurrent financial activity\."\)/);
 assert.doesNotMatch(refund,/status: "PAID"|gateway:\s*'mock'|paymentMethodToken/);
});
test('refund retry does not invoke payment gateway or send external network calls',()=>{
 assert.doesNotMatch(refund,/this\.payments\.refund\(|this\.payments\.createIntent\(|\bfetch\(/);
 assert.doesNotMatch(refund,/\.deleteMany\(|\.delete\(/);
});
