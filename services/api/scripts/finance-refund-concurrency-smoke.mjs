import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Dependency-free behavioral harness for the actual BillingService method.
// PostgreSQL SERIALIZABLE correctness still requires a separate database acceptance run.
const source = readFileSync(new URL("../src/modules/billing/billing.service.ts", import.meta.url), "utf8");
const start = source.indexOf("  async refundPayment(");
const end = source.indexOf("\n  async providerSummary(", start);
assert.ok(start !== -1 && end > start, "refundPayment method must be present");
const method = source.slice(start, end).replace(
  /^\s*async refundPayment\(principal: AuthPrincipal, paymentIntentId: string, input: CreateRefundInput\)/,
  "async refundPayment(principal, paymentIntentId, input)",
).replace("let refund: PaymentRefund | undefined;", "let refund;");

class ConflictException extends Error {}
class BadRequestException extends Error {}
const refundPayment = new Function(
  "Prisma", "ConflictException", "BadRequestException", "FINANCIAL_RETRIES",
  `return ({ ${method} }).refundPayment;`,
)({ TransactionIsolationLevel: { Serializable: "Serializable" } }, ConflictException, BadRequestException, 3);

function fixture({ serializableFailures = 0, gatewayStatuses = ["PENDING"] } = {}) {
  const intent = {
    id: "payment-1", invoiceId: "invoice-1", providerId: "provider-1",
    status: "SUCCEEDED", gatewayIntentRef: "gateway-payment-1",
    amountMinor: 100, currency: "USD",
  };
  const records = [];
  let counter = 0;
  let gatewayCalls = 0;
  let transactionCalls = 0;
  let transactionTail = Promise.resolve();
  const refunds = {
    async findUnique({ where }) {
      return { ...records.find((item) => item.idempotencyKey === where.idempotencyKey) }?.id
        ? { ...records.find((item) => item.idempotencyKey === where.idempotencyKey) }
        : null;
    },
    async findMany({ where }) {
      await new Promise((resolve) => setImmediate(resolve));
      const statuses = Array.isArray(where.status?.in) ? where.status.in : [where.status];
      return records.filter((item) => item.paymentIntentId === where.paymentIntentId && statuses.includes(item.status))
        .map(({ amountMinor }) => ({ amountMinor }));
    },
    async create({ data }) {
      await new Promise((resolve) => setImmediate(resolve));
      if (records.some((item) => item.idempotencyKey === data.idempotencyKey)) {
        const error = new Error("Unique constraint"); error.code = "P2002"; throw error;
      }
      const row = { ...data, id: `refund-${++counter}` };
      records.push(row);
      return { ...row };
    },
    async update({ where, data }) {
      const row = records.find((item) => item.id === where.id);
      Object.assign(row, data);
      return { ...row };
    },
  };
  const prisma = {
    paymentIntent: { async findUnique() { return intent; } },
    paymentRefund: refunds,
    async $transaction(callback, options) {
      assert.equal(options.isolationLevel, "Serializable");
      transactionCalls++;
      const previous = transactionTail;
      let release;
      transactionTail = new Promise((resolve) => { release = resolve; });
      await previous;
      try {
        if (serializableFailures-- > 0) {
          const error = new Error("Serialization conflict"); error.code = "P2034"; throw error;
        }
        return await callback(this);
      } finally {
        release();
      }
    },
  };
  const service = {
    prisma,
    audit: { async write() {} },
    payments: {
      async refund() {
        const status = gatewayStatuses[Math.min(gatewayCalls++, gatewayStatuses.length - 1)];
        return { reference: `gateway-refund-${gatewayCalls}`, status };
      },
    },
    async requireRefundAuthority() {},
    idempotencyKey(value) { return value.trim(); },
    isPrismaError(error, code) { return error?.code === code; },
  };
  const request = (key, amountMinor, reason) => refundPayment.call(
    service, { accountId: "provider-user" }, intent.id,
    { idempotencyKey: key, amountMinor, ...(reason ? { reason } : {}) },
  );
  return { request, records, get gatewayCalls() { return gatewayCalls; }, get transactionCalls() { return transactionCalls; } };
}

test("different-key concurrent refunds cannot reserve beyond the settled payment", async () => {
  const f = fixture();
  const results = await Promise.allSettled([f.request("refund-key-one", 70), f.request("refund-key-two", 70)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.ok(results.find((result) => result.status === "rejected").reason instanceof ConflictException);
  assert.equal(f.records.reduce((sum, row) => sum + row.amountMinor, 0), 70);
  assert.equal(f.gatewayCalls, 1);
});

test("matching-key retry is idempotent and changed amount cannot reuse the key", async () => {
  const f = fixture();
  const first = await f.request("refund-key-three", 60);
  assert.equal((await f.request("refund-key-three", 60)).id, first.id);
  await assert.rejects(f.request("refund-key-three", 90), ConflictException);
  assert.equal(f.gatewayCalls, 1);
});

test("serialization retry happens before any gateway refund", async () => {
  const f = fixture({ serializableFailures: 1 });
  await f.request("refund-key-four", 100);
  assert.equal(f.transactionCalls, 2);
  assert.equal(f.gatewayCalls, 1);
});

test("a known failed refund releases its reserved capacity", async () => {
  const f = fixture({ gatewayStatuses: ["FAILED", "PENDING"] });
  assert.equal((await f.request("refund-key-five", 100)).status, "FAILED");
  assert.equal((await f.request("refund-key-six", 100)).status, "PENDING");
});
