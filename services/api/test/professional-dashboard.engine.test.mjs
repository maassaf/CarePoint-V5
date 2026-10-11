import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboardFinancials, dashboardPeriod } from "../src/modules/billing/professional-dashboard.engine.ts";

test("validates allowed dashboard period", () => {
  assert.equal(dashboardPeriod(undefined), "month");
  assert.equal(dashboardPeriod("year"), "year");
  assert.throws(() => dashboardPeriod("all"), /Invalid dashboard period/);
});

test("aggregates settled revenue, fees, refunds, payout without mixing currencies", () => {
  const input = [
    ["USD", "CHARGE", 10000], ["USD", "INSURANCE_PAYMENT", 2000],
    ["USD", "REFUND", -1500], ["USD", "PLATFORM_FEE", -1200],
    ["USD", "PAYOUT", -5000], ["EUR", "CHARGE", 8000],
  ].map(([currency, type, amountMinor]) => ({
    currency, type, _sum: { amountMinor },
  }));
  const actual = dashboardFinancials(input);
  assert.deepEqual(actual.USD, {
    grossSettledMinor: 12000,
    refundedMinor: 1500,
    platformFeeMinor: 1200,
    netEarnedMinor: 9300,
    payoutsPaidMinor: 5000,
    platformRetentionPercent: 10,
  });
  assert.equal(actual.EUR.grossSettledMinor, 8000);
  assert.equal(actual.EUR.platformFeeMinor, null);
  assert.equal(actual.EUR.platformRetentionPercent, null);
});

test("does not misrepresent absent platform fee postings as 0 percent", () => {
  assert.equal(dashboardFinancials([{currency:"USD",type:"CHARGE",_sum:{amountMinor:4000}}]).USD.platformRetentionPercent, null);
  assert.deepEqual(dashboardFinancials([]), {});
});
