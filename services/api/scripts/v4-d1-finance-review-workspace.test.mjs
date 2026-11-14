// D1 Finance workspace: source-extracted real TypeScript against synthetic
// transactional snapshots. Not a live authenticated API or PSP acceptance.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || "typescript");
const source = readFileSync(new URL("../src/modules/admin-finance/admin-finance.module.ts", import.meta.url), "utf8");
const ui = readFileSync(new URL("../../../apps/admin/components/FinanceOperations.tsx", import.meta.url), "utf8");
const start = source.indexOf("  async workspace(principal: AuthPrincipal) {");
const end = source.indexOf("\n  async act(", start);
assert.ok(start > 0 && end > start, "actual Admin Finance workspace required");
const workspaceMethod = source.slice(start, end).trim();
const harness = "class Harness {\n" +
  "constructor(prisma){this.prisma=prisma;}\n" +
  "requireAdmin(principal){if(principal.role!=='ADMIN')throw Error('FORBIDDEN');}\n" +
  "moneySummary(items){return items.reduce((sum,x)=>sum+x.amountMinor,0);}\n" +
  "provider(providers,id){return providers.get(id)??{id,displayName:'Unknown',status:'UNKNOWN',class:'OTHER_PROVIDER'};}\n" +
  workspaceMethod + "\n}";
const compiled = ts.transpileModule(harness, {
  fileName: "admin-finance-workspace.ts",
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  reportDiagnostics: true,
});
assert.equal((compiled.diagnostics ?? []).filter((item) => item.category === ts.DiagnosticCategory.Error).length, 0);
const Harness = vm.runInNewContext(compiled.outputText + "\nHarness", {
  Date, Map, Set, Math, String, Array,
  OUTSTANDING_INVOICE_STATUSES: ["OPEN", "PARTIALLY_PAID"],
  ACTIVE_PAYMENT_STATUSES: ["REQUIRES_ACTION", "PROCESSING", "FAILED", "SUCCEEDED"],
  ACTIVE_CLAIM_STATUSES: ["SUBMITTED", "ACCEPTED", "PENDING", "ADJUDICATED", "DENIED"],
  PAYOUT_QUEUE_STATUSES: ["PENDING", "PROCESSING", "FAILED"],
  ACTIVE_PAYOUT_STATUSES: ["PENDING", "PROCESSING"],
  MAX_QUEUE: 250,
});
function fixture() {
  const observed = {};
  const provider = { id: "synthetic-provider", displayName: "Synthetic Provider", class: "OTHER_PROVIDER", status: "ACTIVE" };
  const createdAt = new Date("2031-04-10T12:00:00Z");
  const intent = {
    id: "synthetic-capture", invoiceId: "synthetic-invoice", providerId: provider.id,
    amountMinor: 10000, currency: "USD", status: "SUCCEEDED", failureCode: null,
    createdAt, updatedAt: createdAt, succeededAt: createdAt,
  };
  const pending = {
    id: "synthetic-pending-refund", paymentIntentId: intent.id,
    invoiceId: intent.invoiceId, providerId: provider.id,
    amountMinor: 5000, currency: "USD", status: "PENDING",
    createdAt, updatedAt: createdAt,
  };
  return {
    observed,
    service: new Harness({
      invoice: { findMany: async () => [] },
      paymentIntent: { findMany: async () => [intent] },
      paymentRefund: {
        groupBy: async (args) => {
          observed.refundGroupBy = args;
          return [{ paymentIntentId: intent.id, _sum: { amountMinor: 8000 } }];
        },
        findMany: async (args) => {
          observed.refundFindMany = args;
          return [pending];
        },
        count: async (args) => {
          observed.refundCount = args;
          return 1;
        },
      },
      insuranceClaim: { findMany: async () => [] },
      providerPayout: { findMany: async () => [] },
      providerLedgerEntry: { groupBy: async () => [] },
      provider: { findMany: async () => [provider] },
    }),
  };
}

test("D1 Finance refunds reserve pending and succeeded amounts in refundable balance", async () => {
  const f=fixture();
  const snapshot=await f.service.workspace({role:"ADMIN"});
  const row=snapshot.queues.paymentIntents[0];
  assert.equal(row.refundedMinor, 8000);
  assert.equal(row.refundableMinor, 2000, "pending reservations cannot be offered again");
  assert.equal(snapshot.summary.refundablePayments, 2000);
  assert.deepEqual(Array.from(f.observed.refundGroupBy.where.status.in), ["PENDING","SUCCEEDED"]);
  assert.equal(f.observed.refundGroupBy._sum.amountMinor, true);
  assert.deepEqual(Array.from(f.observed.refundGroupBy.by), ["paymentIntentId"]);
  assert.equal(f.observed.refundGroupBy.take, undefined, "do not truncate cumulative reservations");
});

test("D1 Finance exposes only PHI-neutral pending review records, oldest first", async () => {
  const f=fixture();
  const snapshot=await f.service.workspace({role:"ADMIN"});
  assert.equal(snapshot.summary.refundsAwaitingReview, 1);
  assert.equal(f.observed.refundFindMany.where.status, "PENDING");
  assert.equal(f.observed.refundCount.where.status, "PENDING");
  assert.equal(f.observed.refundFindMany.orderBy[0].createdAt, "asc");
  assert.equal(snapshot.queues.refundReviews.length, 1);
  const row=snapshot.queues.refundReviews[0];
  assert.equal(row.status, "PENDING");
  assert.equal(row.verificationRequired, true);
  assert.equal(row.amountMinor, 5000);
  assert.equal(row.provider.displayName, "Synthetic Provider");
  assert.ok(!("gatewayRefundRef" in row));
  assert.ok(!("patientId" in row));
  assert.ok(!("callbackPhone" in row));
  assert.ok(!("retry" in row));
  assert.equal(snapshot.privacy.phiNeutral, true);
  assert.equal(snapshot.privacy.gatewayReferencesExcluded, true);
});

test("D1 forbids non-admin finance review before accessing payment state", async () => {
  const f=fixture();
  await assert.rejects(f.service.workspace({role:"PATIENT"}), /FORBIDDEN/);
  assert.equal(Object.keys(f.observed).length, 0);
});

test("D1 manual review tab cannot initiate PSP retry or reserve release", () => {
  const match = ui.match(/\{queue === "REFUND_REVIEW" \? <section>([\s\S]*?)\n\s*\{queue === "CLAIMS"/);
  assert.ok(match, "read-only refund-review table must be displayed");
  const segment = match[1];
  assert.match(segment, /workspace\?\.queues\.refundReviews/);
  assert.match(segment, /reviewText\.notice/);
  assert.doesNotMatch(segment, /onClick\s*=|action\(\{|crypto\.randomUUID\(|reconcile\(|retry\(/i);
  assert.match(ui, /"REFUND_REVIEW"/);
  for (const locale of ["en", "es", "fr", "ar"]) {
    assert.match(ui, new RegExp("^\\s*" + locale + ": \\{ title:", "m"));
  }
});
