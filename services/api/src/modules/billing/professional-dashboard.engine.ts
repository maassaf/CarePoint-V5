export const DASHBOARD_PERIOD_DAYS = {
  week: 7,
  month: 30,
  year: 365,
} as const;

export type ProfessionalDashboardPeriod = keyof typeof DASHBOARD_PERIOD_DAYS;
export type ProviderLedgerType = "CHARGE" | "INSURANCE_PAYMENT" | "REFUND" | "PLATFORM_FEE" | "PAYOUT";
export type LedgerAggregate = {
  currency: string;
  type: ProviderLedgerType;
  _sum: { amountMinor: number | null };
};

export function dashboardPeriod(value: unknown): ProfessionalDashboardPeriod {
  if (value === undefined || value === null || value === "") return "month";
  if (value === "week" || value === "month" || value === "year") return value;
  throw new Error("Invalid dashboard period: use week, month or year.");
}

export function dashboardFinancials(rows: readonly LedgerAggregate[]) {
  const currencies: Record<string, {
    grossSettledMinor: number;
    refundedMinor: number;
    platformFeeMinor: number | null;
    netEarnedMinor: number;
    payoutsPaidMinor: number;
    platformRetentionPercent: number | null;
  }> = {};
  const seenFees = new Set<string>();
  for (const row of rows) {
    const currency = row.currency;
    const amount = row._sum.amountMinor ?? 0;
    const total = currencies[currency] ??= {
      grossSettledMinor: 0,
      refundedMinor: 0,
      platformFeeMinor: null,
      netEarnedMinor: 0,
      payoutsPaidMinor: 0,
      platformRetentionPercent: null,
    };
    switch (row.type) {
      case "CHARGE":
      case "INSURANCE_PAYMENT":
        total.grossSettledMinor += Math.max(0, amount);
        break;
      case "REFUND":
        total.refundedMinor += Math.max(0, -amount);
        break;
      case "PLATFORM_FEE":
        seenFees.add(currency);
        total.platformFeeMinor = (total.platformFeeMinor ?? 0) + Math.max(0, -amount);
        break;
      case "PAYOUT":
        total.payoutsPaidMinor += Math.max(0, -amount);
        break;
    }
  }
  for (const [currency, total] of Object.entries(currencies)) {
    total.netEarnedMinor = total.grossSettledMinor -
      total.refundedMinor - (total.platformFeeMinor ?? 0);
    total.platformRetentionPercent =
      seenFees.has(currency) && total.grossSettledMinor > 0
        ? Math.round((total.platformFeeMinor ?? 0) / total.grossSettledMinor * 10000) / 100
        : null;
  }
  return currencies;
}
