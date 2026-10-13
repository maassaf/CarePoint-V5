"use client";

import { AppShell } from "@/components/AppShell";
import { RefundReconciliation, refundReconciliationTitle } from "@/components/RefundReconciliation";
import { useI18n } from "@/lib/i18n";

export default function RefundReconciliationPage() {
  const { locale } = useI18n();
  return <AppShell active="05" title={refundReconciliationTitle[locale]}
    eyebrow="FINANCE · READ-ONLY RECONCILIATION">
    <RefundReconciliation />
  </AppShell>;
}
