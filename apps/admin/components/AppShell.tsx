"use client";

import Link from "next/link";
import { AdminOperator } from "@/components/AdminOperator";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useI18n, type Locale, type MessageKey } from "@/lib/i18n";
import { useRuntimeFeatures } from "@/lib/use-runtime-features";

const financeLabels: Record<Locale, string> = {
  en: "Finance & Revenue", ar: "المالية ودورة الإيرادات", fr: "Finance & revenus", es: "Finanzas e ingresos",
};
const patientLabels: Record<Locale, string> = { en:"Patients", ar:"المرضى", fr:"Patients", es:"Pacientes" };
const profileSchemaLabels: Record<Locale, string> = { en:"Clinical Profile Schema", ar:"مخطط الملف السريري", fr:"Schéma du profil clinique", es:"Esquema del perfil clínico" };
const clinicalMetricsLabels: Record<Locale, string> = { en:"Clinical Metrics & Units", ar:"المقاييس والوحدات السريرية", fr:"Métriques & unités cliniques", es:"Métricas y unidades clínicas" };
const alertPolicyLabels: Record<Locale, string> = { en:"Clinical Alert Policies", ar:"سياسات التنبيهات السريرية", fr:"Politiques d’alertes cliniques", es:"Políticas de alertas clínicas" };
const privacyLabels: Record<Locale, string> = { en:"Privacy & Governance", ar:"الخصوصية والحوكمة", fr:"Confidentialité & gouvernance", es:"Privacidad y governance" };
const v2GovernanceLabels: Record<Locale, string> = { en:"V2 Governance", ar:"حوكمة V2", fr:"Gouvernance V2", es:"Gobernanza V2" };
const consentMatrixLabels: Record<Locale, string> = { en:"Consent Access Matrix", ar:"مصفوفة وصول الموافقات", fr:"Matrice d’accès consentement", es:"Matriz de acceso por consentimiento" };
const clinicalAccessLabels: Record<Locale, string> = { en:"Clinical Access Audit", ar:"تدقيق الوصول السريري", fr:"Audit des accès cliniques", es:"Auditoría de acceso clínico" };
const credentialExpiryLabels: Record<Locale, string> = { en:"Credential Expirations", ar:"انتهاء صلاحية الاعتمادات", fr:"Expirations des justificatifs", es:"Vencimiento de credenciales" };
const dependentReviewLabels: Record<Locale, string> = { en:"Dependent Reviews", ar:"مراجعة التابعين", fr:"Revue des personnes à charge", es:"Revisión de dependientes" };
const provenanceLabels: Record<Locale, string> = { en:"Clinical Provenance", ar:"مصدر البيانات السريرية", fr:"Provenance clinique", es:"Procedencia clínica" };
const patientEducationLabels: Record<Locale, string> = { en:"Patient Education", ar:"تثقيف المريض", fr:"Éducation du patient", es:"Educación del paciente" };
const medicationCatalogLabels: Record<Locale, string> = { en:"Medication Catalog", ar:"كتالوج الأدوية", fr:"Catalogue des médicaments", es:"Catálogo de medicamentos" };
const questionnaireBuilderLabels: Record<Locale, string> = { en:"Questionnaire Builder", ar:"منشئ الاستبيانات", fr:"Créateur de questionnaires", es:"Constructor de cuestionarios" };
const questionnaireTriggerLabels: Record<Locale, string> = { en:"Questionnaire Triggers", ar:"قواعد تفعيل الاستبيانات", fr:"Déclencheurs de questionnaires", es:"Triggers de cuestionarios" };
const deviceLabels: Record<Locale, string> = { en:"Medical Devices", ar:"الأجهزة الطبية", fr:"Dispositifs médicaux", es:"Dispositivos médicos" };
const deviceIntegrationLabels: Record<Locale, string> = { en:"Device Integrations", ar:"تكاملات الأجهزة", fr:"Intégrations dispositifs", es:"Integraciones de dispositivos" };
const masterDataLabels: Record<Locale, string> = { en:"Master Data", ar:"البيانات الرئيسية", fr:"Données de référence", es:"Datos maestros" };
const dashboardLabels: Record<Locale, string> = {
  en: "Dashboard", es: "Panel de control", fr: "Tableau de bord", ar: "لوحة المعلومات",
};
const doctorLabels: Record<Locale, string> = {
  en: "Doctors", es: "Médicos", fr: "Médecins", ar: "الأطباء",
};
const otherProviderLabels: Record<Locale, string> = {
  en: "Other Health Providers", es: "Otros proveedores de salud", fr: "Autres professionnels de santé", ar: "مقدمو الرعاية الصحية الآخرون",
};
const transportProviderLabels: Record<Locale, string> = {
  en: "Medical Transport Providers",
  es: "Proveedores de transporte médico",
  fr: "Prestataires de transport médical",
  ar: "مقدمو خدمات النقل الطبي",
};

type NavigationItem = Readonly<{
  id: string;
  href: string;
  labelKey?: MessageKey;
  customLabel?: Record<Locale, string>;
  transportOnly?: boolean;
}>;

type NavigationGroup = Readonly<{
  key: string;
  heading: Record<Locale, string>;
  items: readonly NavigationItem[];
}>;

export const navigationGroups: readonly NavigationGroup[] = [
  {
    key: "people",
    heading: {
      en: "Overview & people", es: "Resumen y personas",
      fr: "Vue d’ensemble et personnes", ar: "نظرة عامة والأشخاص",
    },
    items: [
      { id: "01", customLabel: dashboardLabels, href: "/" },
      { id: "09", customLabel: patientLabels, href: "/patients" },
      { id: "03", customLabel: doctorLabels, href: "/doctors" },
      { id: "02", customLabel: otherProviderLabels, href: "/providers" },
      { id: "27", customLabel: transportProviderLabels, href: "/transport-providers", transportOnly: true },
    ],
  },
  {
    key: "care",
    heading: {
      en: "Care operations", es: "Operaciones asistenciales",
      fr: "Opérations de soins", ar: "عمليات الرعاية",
    },
    items: [
      { id: "04", labelKey: "nav.appointments", href: "/appointments" },
      { id: "06", labelKey: "nav.telehealth", href: "/telehealth" },
      { id: "18", customLabel: dependentReviewLabels, href: "/patients/dependents" },
      { id: "20", customLabel: patientEducationLabels, href: "/patient-education" },
      { id: "24", customLabel: deviceLabels, href: "/devices" },
    ],
  },
  {
    key: "business",
    heading: {
      en: "Finance & insights", es: "Finanzas e informes",
      fr: "Finance et analyses", ar: "المالية والتحليلات",
    },
    items: [
      { id: "05", customLabel: financeLabels, href: "/finance" },
      { id: "07", labelKey: "nav.analytics", href: "/analytics" },
    ],
  },
  {
    key: "governance",
    heading: {
      en: "Security & oversight", es: "Seguridad y supervisión",
      fr: "Sécurité et contrôle", ar: "الأمن والرقابة",
    },
    items: [
      { id: "08", labelKey: "nav.security", href: "/security" },
      { id: "11", customLabel: privacyLabels, href: "/privacy/exports" },
      { id: "12", customLabel: v2GovernanceLabels, href: "/governance" },
      { id: "16", customLabel: clinicalAccessLabels, href: "/clinical-access" },
      { id: "17", customLabel: credentialExpiryLabels, href: "/governance/expirations" },
      { id: "19", customLabel: provenanceLabels, href: "/clinical-provenance" },
    ],
  },
  {
    key: "settings",
    heading: {
      en: "Configuration", es: "Configuración",
      fr: "Configuration", ar: "الإعدادات",
    },
    items: [
      { id: "26", customLabel: masterDataLabels, href: "/master-data" },
      { id: "10", customLabel: profileSchemaLabels, href: "/clinical-config/profile-schema" },
      { id: "13", customLabel: clinicalMetricsLabels, href: "/clinical-config/observations" },
      { id: "14", customLabel: alertPolicyLabels, href: "/clinical-config/alert-policies" },
      { id: "15", customLabel: consentMatrixLabels, href: "/consent-policies" },
      { id: "21", customLabel: medicationCatalogLabels, href: "/medication-catalog" },
      { id: "22", customLabel: questionnaireBuilderLabels, href: "/questionnaires" },
      { id: "23", customLabel: questionnaireTriggerLabels, href: "/questionnaires/triggers" },
      { id: "25", customLabel: deviceIntegrationLabels, href: "/integrations/devices" },
    ],
  },
] as const;

type Props = Readonly<{
  active: string;
  titleKey?: MessageKey;
  eyebrowKey?: MessageKey;
  title?: string;
  eyebrow?: string;
  children: React.ReactNode;
}>;

export function AppShell({ active, titleKey, eyebrowKey, title, eyebrow, children }: Props) {
  const { t, direction, locale } = useI18n();
  const { transportModuleEnabled } = useRuntimeFeatures();
  const renderedTitle = title ?? (titleKey ? t(titleKey) : "");
  const renderedEyebrow = eyebrow ?? (eyebrowKey ? t(eyebrowKey) : "");
  const visibleNavItems = navigationGroups.flatMap((group) => group.items).filter((item) => !item.transportOnly || transportModuleEnabled);
  const navOrderById = new Map(visibleNavItems.map((item, index) => [item.id, index + 1]));
  return <div className="app-shell" data-direction={direction}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">C+</div><div><strong>CarePoint</strong><span>{t("shell.clinicalOperations")}</span></div><i className="live-dot" /></div>
      <div className="command">⌘ <span>{t("shell.globalCommand")}</span><kbd>⌘K</kbd></div>
      <nav className="sidebar-nav" aria-label={t("shell.systemModules")} data-testid="admin-sidebar-navigation">
        {navigationGroups.map((group) => {
          const items = group.items.filter((item) => !item.transportOnly || transportModuleEnabled);
          return items.length === 0 ? null : (
            <div className="nav-group" role="group" aria-label={group.heading[locale]} key={group.key} data-nav-group={group.key}>
              <div className="nav-group-title" aria-hidden="true">{group.heading[locale]}</div>
              {items.map((item) => (
                <Link
                  key={item.id}
                  data-nav-id={item.id}
                  className={["nav-item", active === item.id ? "active" : ""].filter(Boolean).join(" ")}
                  aria-current={active === item.id ? "page" : undefined}
                  href={item.href}
                >
                  <small aria-hidden="true">{String(navOrderById.get(item.id) ?? "").padStart(2, "0")}</small>
                  <span>{item.customLabel?.[locale] ?? (item.labelKey ? t(item.labelKey) : "")}</span>
                  <b aria-hidden="true">{direction === "rtl" ? "‹" : "›"}</b>
                </Link>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="security-pill"><div><small>{t("shell.e2eeStatus")}</small><strong>{t("shell.shieldPolicy")}</strong></div><i /></div>
    </aside>
    <section className="workspace">
      <header className="topbar"><div className="network-pill"><span>◎</span> {t("shell.globalCareNetwork")}</div><div className="topbar-actions"><LanguageSwitcher /><AdminOperator /></div></header>
      <main className="content"><div className="page-title"><div><span>{renderedEyebrow}</span><h1>{renderedTitle}</h1></div><button className="secondary-button">{t("common.exportSnapshot")}</button></div>{children}</main>
    </section>
  </div>;
}
