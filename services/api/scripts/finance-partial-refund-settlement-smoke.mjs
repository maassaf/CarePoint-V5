import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Run actual settlement method against an in-memory transaction adapter.
// No production DB, network or payment gateway is accessed by this harness.
const source = readFileSync(new URL("../src/modules/billing/billing.service.ts", import.meta.url), "utf8");
const start = source.indexOf("  private async settleSuccessfulRefund(");
const end = source.indexOf("\n  private async settlePaidPayout(", start);
assert.ok(start >= 0 && end > start, "settleSuccessfulRefund method must exist");
const method = source.slice(start, end)
  .replace("private async settleSuccessfulRefund(refundId: string, gatewayReference: string)",
    "async settleSuccessfulRefund(refundId, gatewayReference)");
class ConflictException extends Error {}
const settlement = new Function("Prisma", "FINANCIAL_RETRIES", "ConflictException", `return ({${method}}).settleSuccessfulRefund;`)({
  TransactionIsolationLevel: { Serializable: "Serializable" },
}, 3, ConflictException);

function fixture({ paid = 100, alreadyRefunded = 0, refundAmount = 40, initialStatus = "PAID", serializationFailures = 0 } = {}) {
  const refund = {
    id: "refund-1", invoiceId: "invoice-1", paymentIntentId: "payment-1", providerId: "provider-1",
    amountMinor: refundAmount, currency: "USD", status: "PENDING",
  };
  const invoice = {
    id: "invoice-1", amountPaidMinor: paid, amountRefundedMinor: alreadyRefunded,
    status: initialStatus, balanceDueMinor: 0,
  };
  const ledger = [];
  const invoiceUpdates = [];
  let transactionCalls = 0;
  const tx = {
    paymentRefund: {
      async findUnique() { return { ...refund }; },
      async findUniqueOrThrow() { return { ...refund }; },
      async updateMany({ where, data }) {
        if (where.status !== "PENDING" || refund.status !== "PENDING") return { count: 0 };
        Object.assign(refund, data);
        return { count: 1 };
      },
    },
    invoice: {
      async findUniqueOrThrow() { return { ...invoice }; },
      async update({ data }) {
        invoiceUpdates.push({ ...data });
        Object.assign(invoice, data);
        return { ...invoice };
      },
    },
    providerLedgerEntry: {
      async create({ data }) { ledger.push(data); return data; },
    },
  };
  const service = {
    prisma: {
      async $transaction(action, options) {
        transactionCalls += 1;
        assert.equal(options.isolationLevel, "Serializable");
        if (serializationFailures-- > 0) {
          const error = new Error("Serialization conflict");
          error.code = "P2034";
          throw error;
        }
        return action(tx);
      },
    },
    isPrismaError(error, code) { return error?.code === code; },
  };
  return {
    refund,
    invoice,
    ledger,
    invoiceUpdates,
    get transactionCalls() { return transactionCalls; },
    settle: () => settlement.call(service, refund.id, "gateway-refund-1"),
  };
}

test("partial refund preserves PAID invoice status rather than reporting it fully REFUNDED", async () => {
  const f = fixture({ paid: 100, refundAmount: 40 });
  await f.settle();
  assert.equal(f.invoice.amountRefundedMinor, 40);
  assert.equal(f.invoice.status, "PAID");
  assert.deepEqual(f.invoiceUpdates, [{ amountRefundedMinor: 40, status: "PAID" }]);
  assert.equal(f.ledger.length, 1);
  assert.equal(f.ledger[0].amountMinor, -40);
});

test("cumulative full refund transitions invoice to REFUNDED", async () => {
  const f = fixture({ paid: 100, alreadyRefunded: 60, refundAmount: 40 });
  await f.settle();
  assert.equal(f.invoice.amountRefundedMinor, 100);
  assert.equal(f.invoice.status, "REFUNDED");
});

test("settlement of an already successful refund cannot duplicate ledger entry", async () => {
  const f = fixture({ paid: 100, refundAmount: 40 });
  await f.settle();
  await f.settle();
  assert.equal(f.ledger.length, 1);
  assert.equal(f.invoice.amountRefundedMinor, 40);
});

test("serialization conflict during refund settlement retries without duplicating a ledger entry", async () => {
  const f = fixture({ paid: 100, refundAmount: 40, serializationFailures: 1 });
  const settled = await f.settle();
  assert.equal(settled.status, "SUCCEEDED");
  assert.equal(f.transactionCalls, 2);
  assert.equal(f.ledger.length, 1);
  assert.equal(f.invoice.amountRefundedMinor, 40);
});

test("persistent settlement serialization conflict stops after the configured three attempts", async () => {
  const f = fixture({ paid: 100, refundAmount: 40, serializationFailures: 8 });
  await assert.rejects(f.settle(), ConflictException);
  assert.equal(f.transactionCalls, 3);
  assert.equal(f.ledger.length, 0);
  assert.equal(f.invoice.amountRefundedMinor, 0);
});
