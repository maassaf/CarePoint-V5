"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminPagination, paginateItems } from "@/components/AdminPagination";
import { useI18n, type Locale } from "@/lib/i18n";
import styles from "./FinanceOperations.module.css";

type Status = "PENDING" | "PROCESSING" | "SUCCEEDED" | "FAILED" | "PARTIAL";
type Action = "VERIFY_SETTLEMENT_REFERENCE" | "INVESTIGATE_EXPIRED_LEASE" | "RECONCILE_AND_RETRY" | "WAIT_FOR_WORKER";
type Decision = {
  decisionEventId: string; appointmentId: string; providerId: string; status: Status;
  currency: string; totalLegs: number; settledLegs: number;
  totalAmountMinor: number; settledAmountMinor: number;
};
type Leg = {
  jobId: string; decisionEventId: string; appointmentId: string; providerId: string;
  sourceKind: string; sourceRef: string; amountMinor: number; currency: string;
  status: Status; aggregateStatus: Status; attemptCount: number; lastErrorCode: string | null;
  gatewayReferenceRecorded: boolean; leaseUntil: string | null;
  nextAttemptAt: string; updatedAt: string; nextAction: Action; requiresReview: boolean;
};
type Inbox = { generatedAt: string; totalOpen: number; returnedCount: number; hasMore: boolean; readOnly: true; decisions: Decision[]; openLegs: Leg[] };
type Copy = {
  heading: string; back: string; refresh: string; loading: string; unavailable: string;
  privacy: string; empty: string; total: string; truncated: string;
  decision: string; provider: string; source: string; amount: string; status: string;
  aggregate: string; settled: string; retries: string; error: string; updated: string;
  reference: string; recorded: string; missing: string; next: string; review: string;
  state: Record<Status, string>; action: Record<Action, string>;
};

export const professionalDeclineCompensationsTitle: Record<Locale, string> = {
  en: "Declined-care compensations", es: "Compensaciones por rechazo de atención",
  fr: "Compensations des soins refusés", ar: "تعويضات رفض تقديم الرعاية",
};
const copy: Record<Locale, Copy> = {
  en: {
    heading:"Open declined-care financial exceptions", back:"Back to Finance", refresh:"Refresh", loading:"Loading compensations…",
    unavailable:"Compensation queue is temporarily unavailable. No financial action was performed.",
    privacy:"Read-only queue. Card refund and insurance reversal run only through the gated background worker. Verify uncertain settlements with the gateway before retrying.",
    empty:"No declined-care compensations currently require attention.",total:"Open compensation legs",truncated:"Only the first 250 open jobs are shown.",
    decision:"Decision",provider:"Provider ID",source:"Origin",amount:"Amount",status:"Job status",aggregate:"Decision status",settled:"Settled legs",retries:"Attempts",error:"Last error",updated:"Updated",reference:"Gateway reference",recorded:"Recorded",missing:"Missing",next:"Next step",review:"Review required",
    state:{PENDING:"Pending",PROCESSING:"Processing",SUCCEEDED:"Succeeded",FAILED:"Failed",PARTIAL:"Partially settled"},
    action:{VERIFY_SETTLEMENT_REFERENCE:"Verify external settlement reference",INVESTIGATE_EXPIRED_LEASE:"Investigate expired worker lease",RECONCILE_AND_RETRY:"Reconcile gateway outcome before retry",WAIT_FOR_WORKER:"Await gated worker"},
  },
  es: {
    heading:"Incidencias financieras por rechazo de atención",back:"Volver a Finanzas",refresh:"Actualizar",loading:"Cargando compensaciones…",
    unavailable:"La cola de compensaciones no está disponible. No se ha ejecutado ninguna operación financiera.",
    privacy:"Consulta de solo lectura. El reembolso de tarjeta y la reversión del seguro solo se ejecutan mediante el proceso automático controlado. Comprueba los resultados inciertos con la pasarela antes de reintentar.",
    empty:"No hay compensaciones por rechazo que requieran atención.",total:"Compensaciones abiertas",truncated:"Solo se muestran las primeras 250 operaciones abiertas.",
    decision:"Decisión",provider:"ID del proveedor",source:"Origen",amount:"Importe",status:"Estado",aggregate:"Estado conjunto",settled:"Operaciones liquidadas",retries:"Intentos",error:"Último error",updated:"Actualizado",reference:"Referencia externa",recorded:"Registrada",missing:"Ausente",next:"Siguiente paso",review:"Revisión necesaria",
    state:{PENDING:"Pendiente",PROCESSING:"En proceso",SUCCEEDED:"Completada",FAILED:"Fallida",PARTIAL:"Compensación parcial"},
    action:{VERIFY_SETTLEMENT_REFERENCE:"Verificar referencia de liquidación externa",INVESTIGATE_EXPIRED_LEASE:"Investigar bloqueo temporal caducado",RECONCILE_AND_RETRY:"Conciliar con la pasarela antes del reintento",WAIT_FOR_WORKER:"Esperar al proceso automático controlado"},
  },
  fr: {
    heading:"Anomalies financières liées aux soins refusés",back:"Retour aux finances",refresh:"Actualiser",loading:"Chargement des compensations…",
    unavailable:"File temporairement indisponible. Aucune opération financière n’a été exécutée.",
    privacy:"Consultation uniquement. Les remboursements et annulations d’assurance passent exclusivement par le traitement automatique contrôlé. Vérifiez les règlements incertains avant toute relance.",
    empty:"Aucune compensation de soins refusés à examiner.",total:"Compensations ouvertes",truncated:"Seules les 250 premières opérations ouvertes sont affichées.",
    decision:"Décision",provider:"ID prestataire",source:"Origine",amount:"Montant",status:"Statut",aggregate:"Statut global",settled:"Opérations réglées",retries:"Tentatives",error:"Dernière erreur",updated:"Mise à jour",reference:"Référence externe",recorded:"Enregistrée",missing:"Absente",next:"Étape suivante",review:"Examen nécessaire",
    state:{PENDING:"En attente",PROCESSING:"En cours",SUCCEEDED:"Terminée",FAILED:"Échec",PARTIAL:"Partiellement réglée"},
    action:{VERIFY_SETTLEMENT_REFERENCE:"Vérifier la référence externe",INVESTIGATE_EXPIRED_LEASE:"Examiner le verrou expiré",RECONCILE_AND_RETRY:"Rapprocher le résultat avant relance",WAIT_FOR_WORKER:"Attendre le traitement contrôlé"},
  },
  ar: {
    heading:"الاستثناءات المالية للرعاية المرفوضة",back:"العودة إلى المالية",refresh:"تحديث",loading:"جارٍ تحميل التعويضات…",
    unavailable:"قائمة التعويضات غير متاحة مؤقتاً؛ لم تُنفَّذ أي عملية مالية.",
    privacy:"عرض للقراءة فقط. تتم استعادة مدفوعات البطاقة وإلغاء تفويض التأمين عبر العامل الآلي المقيّد فقط. تحقّق من نتائج التسوية غير المؤكدة قبل إعادة المحاولة.",
    empty:"لا توجد تعويضات عن الرعاية المرفوضة تتطلب المراجعة.",total:"عمليات التعويض المفتوحة",truncated:"يتم عرض أول 250 عملية مفتوحة فقط.",
    decision:"القرار",provider:"معرّف مقدم الخدمة",source:"المصدر",amount:"المبلغ",status:"الحالة",aggregate:"الحالة الإجمالية",settled:"العمليات المكتملة",retries:"المحاولات",error:"آخر خطأ",updated:"آخر تحديث",reference:"المرجع الخارجي",recorded:"مسجّل",missing:"مفقود",next:"الخطوة التالية",review:"مراجعة مطلوبة",
    state:{PENDING:"معلّق",PROCESSING:"قيد المعالجة",SUCCEEDED:"مكتمل",FAILED:"فشل",PARTIAL:"مكتمل جزئياً"},
    action:{VERIFY_SETTLEMENT_REFERENCE:"التحقق من مرجع التسوية الخارجي",INVESTIGATE_EXPIRED_LEASE:"التحقق من انتهاء مهلة المعالجة",RECONCILE_AND_RETRY:"مطابقة نتيجة البوابة قبل إعادة المحاولة",WAIT_FOR_WORKER:"انتظار المعالجة الآلية المقيّدة"},
  },
};

function short(value: string) { return value.length > 14 ? value.slice(0, 10) + "…" : value; }
function amount(minor: number, currency: string, locale: Locale) {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(minor / 100); }
  catch { return currency + " " + (minor / 100).toFixed(2); }
}
function timestamp(raw: string, locale: Locale) {
  try { return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(raw)); }
  catch { return raw; }
}

export function ProfessionalDeclineCompensations() {
  const { locale } = useI18n();
  const c = copy[locale];
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/finance/decline-compensations", { cache: "no-store" });
      if (!response.ok) throw new Error("Decline compensation access denied or unavailable");
      const data = await response.json() as Inbox;
      if (data.readOnly !== true || !Array.isArray(data.openLegs) || !Array.isArray(data.decisions)) throw new Error("Invalid compensation queue response");
      setInbox(data);
      setPage(1);
      setError(false);
    } catch {
      setInbox(null);
      setError(true);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pageRows = paginateItems(inbox?.openLegs ?? [], page, pageSize);
  const counts = new Map<string, Decision>((inbox?.decisions ?? []).map(row => [row.decisionEventId, row] as const));
  return <section dir={locale === "ar" ? "rtl" : "ltr"}>
    <div className={styles.toolbar}>
      <div><strong>{c.heading}</strong><Link href="/finance" className={styles.refresh}>{c.back}</Link></div>
      <button className={styles.refresh} type="button" disabled={loading} onClick={() => void load()}>{c.refresh}</button>
    </div>
    <div className={styles.privacy}>{c.privacy}</div>
    {loading && !inbox ? <div role="status">{c.loading}</div> : null}
    {error ? <div className={styles.error} role="alert">{c.unavailable}</div> : null}
    {inbox ? <>
      <p aria-live="polite">{c.total}: <strong>{inbox.totalOpen}</strong></p>
      {inbox.hasMore ? <div className={styles.error} role="status">{c.truncated}</div> : null}
      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>{c.decision}</th><th>{c.provider}</th><th>{c.source}</th><th>{c.amount}</th><th>{c.status}</th><th>{c.aggregate}</th><th>{c.settled}</th><th>{c.retries}</th><th>{c.error}</th><th>{c.updated}</th><th>{c.reference}</th><th>{c.next}</th></tr></thead>
          <tbody>{pageRows.map(row => {
            const decision = counts.get(row.decisionEventId);
            return <tr key={row.jobId}>
              <td title={row.decisionEventId}>{short(row.decisionEventId)}</td>
              <td title={row.providerId}>{short(row.providerId)}</td>
              <td>{row.sourceKind}</td>
              <td>{amount(row.amountMinor, row.currency, locale)}</td>
              <td>{c.state[row.status]}</td>
              <td>{c.state[row.aggregateStatus]}</td>
              <td>{decision ? `${decision.settledLegs}/${decision.totalLegs}` : "—"}</td>
              <td>{row.attemptCount}</td>
              <td>{row.lastErrorCode ?? "—"}</td>
              <td>{timestamp(row.updatedAt, locale)}</td>
              <td>{row.gatewayReferenceRecorded ? c.recorded : c.missing}</td>
              <td>{c.action[row.nextAction]}{row.requiresReview ? ` · ${c.review}` : ""}</td>
            </tr>;
          })}</tbody>
        </table>
        {inbox.openLegs.length === 0 ? <div className={styles.empty}>{c.empty}</div> : null}
      </div>
      <AdminPagination page={page} pageSize={pageSize} total={inbox.openLegs.length}
        onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }} />
    </> : null}
  </section>;
}
