"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AdminPagination, paginateItems } from "@/components/AdminPagination";
import { useI18n, type Locale } from "@/lib/i18n";
import styles from "./FinanceOperations.module.css";

type ReconciliationFlag =
  | "PSP_REFERENCE_MISSING" | "REFUND_LEDGER_WHILE_PENDING"
  | "INVOICE_REFUNDED_WHILE_PENDING" | "INVOICE_NOT_FOUND"
  | "PENDING_OVER_30_MINUTES";
type RefundReview = {
  refundId: string; invoiceId: string; paymentIntentId: string;
  providerId: string; amountMinor: number; currency: string;
  gatewayReferenceRecorded: boolean; createdAt: string; updatedAt: string;
  requiresReview: boolean; flags: ReconciliationFlag[];
  nextAction: "VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT";
};
type Inbox = {
  generatedAt: string; totalPending: number; returnedCount: number;
  hasMore: boolean; readOnly: true; rows: RefundReview[];
};

type Copy = {
  heading: string; back: string; refresh: string; loading: string;
  unavailable: string; privacy: string; empty: string; total: string;
  truncated: string; refund: string; invoice: string; provider: string;
  amount: string; date: string; review: string; nextStep: string;
  reference: string; referenceYes: string; referenceNo: string;
  verifyPsp: string; inspect: string;
  flags: Record<ReconciliationFlag, string>;
};

export const refundReconciliationTitle: Record<Locale, string> = {
  en: "Pending refund reconciliation", es: "Conciliación de reembolsos pendientes",
  fr: "Rapprochement des remboursements en attente",
  ar: "تسوية المبالغ المستردة المعلقة",
};
const copy: Record<Locale, Copy> = {
  en: {
    heading:"Review pending refunds",back:"Back to Finance",refresh:"Refresh",
    loading:"Loading reconciliation queue…",unavailable:"Reconciliation queue is unavailable; no refund has been changed.",
    privacy:"Read-only queue. Verify the refund status with the payment provider before taking action. No payment gateway operation is performed here.",
    empty:"No pending refunds currently require reconciliation.",total:"Total pending",
    truncated:"The list is limited to 250 items; additional pending refunds exist.",
    refund:"Refund",invoice:"Invoice",provider:"Provider ID",amount:"Amount",date:"Created",
    review:"Review reasons",nextStep:"Next step",reference:"Provider reference",
    referenceYes:"Recorded",referenceNo:"Missing",verifyPsp:"Verify status with payment provider",
    inspect:"Awaiting verification",
    flags:{
      PSP_REFERENCE_MISSING:"Provider reference missing",
      REFUND_LEDGER_WHILE_PENDING:"Refund ledger exists while request is pending",
      INVOICE_REFUNDED_WHILE_PENDING:"Invoice marked refunded while request is pending",
      INVOICE_NOT_FOUND:"Related invoice not found",
      PENDING_OVER_30_MINUTES:"Pending longer than 30 minutes",
    },
  },
  es: {
    heading:"Revisar reembolsos pendientes",back:"Volver a Finanzas",refresh:"Actualizar",
    loading:"Cargando cola de conciliación…",unavailable:"La cola no está disponible; no se ha modificado ningún reembolso.",
    privacy:"Consulta de solo lectura. Comprueba el estado con el proveedor de pagos antes de actuar. Esta pantalla no ejecuta reembolsos.",
    empty:"No hay reembolsos pendientes de conciliación.",total:"Pendientes",
    truncated:"La lista está limitada a 250 elementos; hay más reembolsos pendientes.",
    refund:"Reembolso",invoice:"Factura",provider:"ID del proveedor",amount:"Importe",date:"Creado",
    review:"Motivos de revisión",nextStep:"Próximo paso",reference:"Referencia del proveedor",
    referenceYes:"Registrada",referenceNo:"Ausente",verifyPsp:"Verificar el estado con el proveedor de pagos",
    inspect:"Pendiente de verificación",
    flags:{
      PSP_REFERENCE_MISSING:"Falta la referencia del proveedor",
      REFUND_LEDGER_WHILE_PENDING:"Existe asiento de reembolso todavía pendiente",
      INVOICE_REFUNDED_WHILE_PENDING:"Factura reembolsada con solicitud pendiente",
      INVOICE_NOT_FOUND:"No se encuentra la factura relacionada",
      PENDING_OVER_30_MINUTES:"Pendiente más de 30 minutos",
    },
  },
  fr: {
    heading:"Examiner les remboursements en attente",back:"Retour aux finances",refresh:"Actualiser",
    loading:"Chargement du rapprochement…",unavailable:"La liste est indisponible ; aucun remboursement n’a été modifié.",
    privacy:"Consultation uniquement. Vérifiez le statut auprès du prestataire de paiement avant toute action. Aucun remboursement n’est exécuté ici.",
    empty:"Aucun remboursement en attente.",total:"En attente",
    truncated:"La liste est limitée à 250 éléments ; d’autres remboursements sont en attente.",
    refund:"Remboursement",invoice:"Facture",provider:"ID prestataire",amount:"Montant",date:"Créé",
    review:"Motifs d’examen",nextStep:"Étape suivante",reference:"Référence prestataire",
    referenceYes:"Enregistrée",referenceNo:"Absente",verifyPsp:"Vérifier auprès du prestataire de paiement",
    inspect:"Vérification en attente",
    flags:{
      PSP_REFERENCE_MISSING:"Référence prestataire manquante",
      REFUND_LEDGER_WHILE_PENDING:"Écriture de remboursement malgré le statut en attente",
      INVOICE_REFUNDED_WHILE_PENDING:"Facture remboursée avec demande en attente",
      INVOICE_NOT_FOUND:"Facture associée introuvable",
      PENDING_OVER_30_MINUTES:"En attente depuis plus de 30 minutes",
    },
  },
  ar: {
    heading:"مراجعة المبالغ المستردة المعلقة",back:"العودة إلى المالية",refresh:"تحديث",
    loading:"جارٍ تحميل قائمة التسوية…",unavailable:"قائمة التسوية غير متاحة؛ لم يتم تغيير أي استرداد.",
    privacy:"عرض للقراءة فقط. تحقّق من حالة الاسترداد لدى مزوّد الدفع قبل اتخاذ إجراء. لا تُنفَّذ أي عملية استرداد من هذه الشاشة.",
    empty:"لا توجد مبالغ مستردة معلقة للتسوية.",total:"الإجمالي المعلق",
    truncated:"تُعرض أول 250 عملية فقط؛ توجد عمليات أخرى معلقة.",
    refund:"الاسترداد",invoice:"الفاتورة",provider:"معرّف مزوّد الخدمة",amount:"المبلغ",date:"تاريخ الإنشاء",
    review:"أسباب المراجعة",nextStep:"الخطوة التالية",reference:"مرجع مزوّد الدفع",
    referenceYes:"مسجّل",referenceNo:"مفقود",verifyPsp:"تحقّق من الحالة لدى مزوّد الدفع",
    inspect:"بانتظار التحقّق",
    flags:{
      PSP_REFERENCE_MISSING:"مرجع مزوّد الدفع مفقود",
      REFUND_LEDGER_WHILE_PENDING:"يوجد قيد استرداد رغم بقاء الطلب معلقًا",
      INVOICE_REFUNDED_WHILE_PENDING:"الفاتورة مستردة والطلب ما زال معلقًا",
      INVOICE_NOT_FOUND:"لم يتم العثور على الفاتورة المرتبطة",
      PENDING_OVER_30_MINUTES:"معلق لأكثر من 30 دقيقة",
    },
  },
};

function short(value: string) {
  return value.length > 12 ? value.slice(0, 8) + "…" : value;
}
function amount(minor: number, currency: string, locale: Locale) {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency }).format(minor / 100); }
  catch { return currency + " " + (minor / 100).toFixed(2); }
}
function timestamp(raw: string, locale: Locale) {
  try { return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(raw)); }
  catch { return raw; }
}

export function RefundReconciliation() {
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
      const response = await fetch("/api/admin/finance/refund-reconciliation", { cache: "no-store" });
      if (!response.ok) throw new Error("Reconciliation access denied or unavailable");
      const data = await response.json() as Inbox;
      if (data.readOnly !== true || !Array.isArray(data.rows)) throw new Error("Invalid reconciliation response");
      setInbox(data);
      setError(false);
    } catch {
      setInbox(null);
      setError(true);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return <section dir={locale === "ar" ? "rtl" : "ltr"}>
    <div className={styles.toolbar}>
      <div>
        <strong>{c.heading}</strong>
        <Link href="/finance" className={styles.refresh}>{c.back}</Link>
      </div>
      <button className={styles.refresh} type="button" disabled={loading} onClick={() => void load()}>{c.refresh}</button>
    </div>
    <div className={styles.privacy}>{c.privacy}</div>
    {loading && !inbox ? <div role="status">{c.loading}</div> : null}
    {error ? <div className={styles.error} role="alert">{c.unavailable}</div> : null}
    {inbox ? <>
      <p aria-live="polite">{c.total}: <strong>{inbox.totalPending}</strong></p>
      {inbox.hasMore ? <div className={styles.error} role="status">{c.truncated}</div> : null}
      <div className={styles.tableWrap}>
        <table>
          <thead><tr>
            <th>{c.refund}</th><th>{c.invoice}</th><th>{c.provider}</th>
            <th>{c.amount}</th><th>{c.date}</th><th>{c.reference}</th>
            <th>{c.review}</th><th>{c.nextStep}</th>
          </tr></thead>
          <tbody>{paginateItems(inbox.rows, page, pageSize).map(item => <tr key={item.refundId}>
            <td title={item.refundId}>{short(item.refundId)}</td>
            <td title={item.invoiceId}>{short(item.invoiceId)}</td>
            <td title={item.providerId}>{short(item.providerId)}</td>
            <td>{amount(item.amountMinor, item.currency, locale)}</td>
            <td>{timestamp(item.createdAt, locale)}</td>
            <td>{item.gatewayReferenceRecorded ? c.referenceYes : c.referenceNo}</td>
            <td>{item.flags.length ? item.flags.map(flag => <small key={flag}>{c.flags[flag]}</small>) : c.inspect}</td>
            <td>{c.verifyPsp}</td>
          </tr>)}</tbody>
        </table>
        {inbox.rows.length === 0 ? <div className={styles.empty}>{c.empty}</div> : null}
      </div>
      <AdminPagination page={page} pageSize={pageSize} total={inbox.rows.length}
        onPageChange={setPage} onPageSizeChange={size => { setPageSize(size); setPage(1); }} />
    </> : null}
  </section>;
}
