// D1 source-extracted genuine TypeScript reservation logic executed with a
// SERIALIZED synthetic PostgreSQL transaction model, without a PSP or real DB.
// These tests are NOT authenticated HTTP UAT or proof of real PG isolation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const reservationSource = readFileSync(
  new URL("../src/modules/billing/refund-reservation.ts", import.meta.url), "utf8");
const billingSource = readFileSync(
  new URL("../src/modules/billing/billing.service.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(reservationSource, {
  fileName: "refund-reservation.ts",
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  reportDiagnostics: true,
});
assert.equal((compiled.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error).length, 0);
const reserveCapturedRefund = vm.runInNewContext(
  compiled.outputText + "\nexports.reserveCapturedRefund",
  {
    exports: {},
    require: (name) => {
      assert.equal(name, "@prisma/client");
      return { Prisma: { TransactionIsolationLevel: { Serializable: "Serializable" } } };
    },
    Number, Error, Promise, Array,
  },
);
assert.equal(typeof reserveCapturedRefund, "function");

const settledIntent = Object.freeze({
  id: "synthetic-capture-01",
  invoiceId: "synthetic-invoice",
  providerId: "synthetic-provider",
  gatewayIntentRef: "synthetic-gateway-capture",
  status: "SUCCEEDED",
  currency: "SAR",
  amountMinor: 10000,
});
function fixture(initial = []) {
  const rows = [...initial];
  let queue = Promise.resolve();
  let transactions = 0;
  let intent = { ...settledIntent };
  const tx = {
    $queryRaw: async () => [{ id: intent.id }],
    paymentIntent: { findUnique: async ({ where }) => where.id === intent.id ? intent : null },
    paymentRefund: {
      findUnique: async ({ where }) =>
        rows.find((row) => row.idempotencyKey === where.idempotencyKey) ?? null,
      aggregate: async ({ where }) => {
        assert.equal(where.paymentIntentId, intent.id);
        assert.deepEqual(Array.from(where.status.in), ["PENDING", "SUCCEEDED"]);
        return { _sum: { amountMinor: rows
          .filter((row) => row.paymentIntentId === intent.id &&
            ["PENDING", "SUCCEEDED"].includes(row.status))
          .reduce((total, row) => total + row.amountMinor, 0) } };
      },
      create: async ({ data }) => {
        assert.equal(data.status, "PENDING");
        const row = { id: "synthetic-refund-" + (rows.length + 1), ...data };
        rows.push(row);
        return row;
      },
    },
  };
  return {
    rows,
    get transactions() { return transactions; },
    setIntent(value) { intent = { ...intent, ...value }; },
    prisma: {
      $transaction: async (work, options) => {
        assert.equal(options.isolationLevel, "Serializable");
        const previous = queue;
        let unlock;
        queue = new Promise((resolve) => { unlock = resolve; });
        await previous;
        transactions++;
        try { return await work(tx); }
        finally { unlock(); }
      },
    },
  };
}
const request = (overrides = {}) => ({
  paymentIntentId: settledIntent.id,
  idempotencyKey: "synthetic-key",
  amountMinor: 8000,
  currency: "SAR",
  ...overrides,
});

test("D1 parallel issuers cannot reserve 16000 from one captured 10000", async () => {
  const f = fixture();
  const results = await Promise.allSettled([
    reserveCapturedRefund(f.prisma, request({ idempotencyKey: "operator" })),
    reserveCapturedRefund(f.prisma, request({ idempotencyKey: "professional-decline" })),
  ]);
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  assert.equal(results.filter((row) => row.status === "rejected").length, 1);
  assert.match(String(results.find((row) => row.status === "rejected").reason), /REFUND_EXCEEDS_CAPTURE/);
  assert.equal(f.rows.length, 1);
  assert.equal(f.rows[0].status, "PENDING");
  assert.equal(f.transactions, 2);
});

test("D1 original PENDING idempotency key never authorizes a second PSP attempt", async () => {
  const f = fixture();
  const first = await reserveCapturedRefund(f.prisma, request());
  const retry = await reserveCapturedRefund(f.prisma, request());
  assert.equal(first.createdOrReopened, true);
  assert.equal(retry.createdOrReopened, false);
  assert.equal(first.refund.id, retry.refund.id);
  assert.equal(f.rows.length, 1);
});

test("D1 identical key cannot be recycled with changed amount, reason, currency or captured source", async () => {
  const f = fixture();
  await reserveCapturedRefund(f.prisma, request({ reason: "original" }));
  for (const modified of [
    { amountMinor: 6000, reason: "original" },
    { amountMinor: 8000, reason: "changed" },
    { paymentIntentId: "another-source", reason: "original" },
  ]) {
    await assert.rejects(
      reserveCapturedRefund(f.prisma, request(modified)),
      /REFUND_IDEMPOTENCY_CONFLICT|INVALID_PAYMENT_SOURCE/,
    );
  }
  assert.equal(f.rows.length, 1);
});

test("D1 PENDING plus SUCCEEDED reservations consume captured capacity", async () => {
  const f = fixture([
    { id: "earlier-pending", paymentIntentId: settledIntent.id, status: "PENDING", amountMinor: 4500, idempotencyKey: "pending-a" },
    { id: "earlier-settled", paymentIntentId: settledIntent.id, status: "SUCCEEDED", amountMinor: 4000, idempotencyKey: "settled-b" },
  ]);
  await assert.rejects(
    reserveCapturedRefund(f.prisma, request({ idempotencyKey: "third", amountMinor: 2000 })),
    /REFUND_EXCEEDS_CAPTURE/,
  );
  const remaining = await reserveCapturedRefund(f.prisma,
    request({ idempotencyKey: "remainder", amountMinor: 1500 }));
  assert.equal(remaining.createdOrReopened, true);
  assert.equal(f.rows.length, 3);
});

test("D1 failed existing key cannot reopen; a separately authorized new command can use released capacity", async () => {
  const f = fixture([
    { id: "verified-failed", paymentIntentId: settledIntent.id, status: "FAILED", amountMinor: 8000,
      idempotencyKey: "synthetic-key", currency: "SAR", reason: null },
  ]);
  const replay = await reserveCapturedRefund(f.prisma, request());
  assert.equal(replay.createdOrReopened, false);
  assert.equal(replay.refund.status, "FAILED");
  const newCommand = await reserveCapturedRefund(f.prisma, request({ idempotencyKey: "new-authorized-key" }));
  assert.equal(newCommand.createdOrReopened, true);
  assert.equal(f.rows.length, 2);
});

test("D1 invalid payment, currency, amount and idempotency fail without reservation", async () => {
  const f = fixture();
  await assert.rejects(reserveCapturedRefund(f.prisma, request({ amountMinor: 0 })), /REFUND_INVALID_AMOUNT/);
  await assert.rejects(reserveCapturedRefund(f.prisma, request({ idempotencyKey: "" })), /REFUND_INVALID_IDEMPOTENCY_KEY/);
  await assert.rejects(reserveCapturedRefund(f.prisma, request({ currency: "USD" })), /REFUND_CURRENCY_MISMATCH/);
  f.setIntent({ status: "PENDING" });
  await assert.rejects(reserveCapturedRefund(f.prisma, request()), /INVALID_PAYMENT_SOURCE/);
  assert.equal(f.rows.length, 0);
});

const refundMethod = billingSource.slice(
  billingSource.indexOf("  async refundPayment("),
  billingSource.indexOf("  async providerSummary("));
const settleMethod = billingSource.slice(
  billingSource.indexOf("  private async settleSuccessfulRefund("),
  billingSource.indexOf("  private async settlePaidPayout("));
test("D1 integration reserves before PSP and refuses replay or external unverified settlement", () => {
  assert.match(refundMethod, /reserveCapturedRefund\(this\.prisma/);
  assert.ok(refundMethod.indexOf("reserveCapturedRefund(this.prisma") <
    refundMethod.indexOf("this.payments.refund("));
  assert.match(refundMethod, /if \(!createdOrReopened\) return refund/);
  assert.match(refundMethod, /gateway\.gateway === "MOCK_PSP" && gateway\.status === "SUCCEEDED"/);
  assert.match(refundMethod, /data: \{ gatewayRefundRef: gateway\.reference, status: "PENDING" \}/);
  assert.doesNotMatch(refundMethod, /status: gateway\.status/);
});

test("D1 partial settlements retain invoice history and full settlements require paid threshold", () => {
  assert.match(settleMethod, /amountRefundedMinor > invoice\.amountPaidMinor/);
  assert.match(settleMethod, /amountRefundedMinor === invoice\.amountPaidMinor \? "REFUNDED" : invoice\.status/);
  assert.match(settleMethod, /status: "PENDING"/);
  assert.match(settleMethod, /isolationLevel: Prisma\.TransactionIsolationLevel\.Serializable/);
});
