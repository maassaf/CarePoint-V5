"use client";

import { AppShell } from "@/components/AppShell";
import { ProfessionalDeclineCompensations, professionalDeclineCompensationsTitle } from "@/components/ProfessionalDeclineCompensations";
import { useI18n } from "@/lib/i18n";

export default function ProfessionalDeclineCompensationsPage() {
  const { locale } = useI18n();
  return <AppShell active="05" title={professionalDeclineCompensationsTitle[locale]} eyebrow="FINANCE · READ-ONLY TRIAGE">
    <ProfessionalDeclineCompensations />
  </AppShell>;
}
