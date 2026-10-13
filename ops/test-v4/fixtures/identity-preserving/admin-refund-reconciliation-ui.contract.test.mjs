import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../../../../',import.meta.url);
const file=(p)=>readFileSync(new URL(p,root),'utf8');
const route=file('apps/admin/app/api/admin/finance/refund-reconciliation/route.ts');
const page=file('apps/admin/app/finance/refund-reconciliation/page.tsx');
const ui=file('apps/admin/components/RefundReconciliation.tsx');
const finance=file('apps/admin/components/FinanceOperations.tsx');

test('GET-only admin proxy uses existing authenticated backend forwarding',()=>{
 assert.match(route,/export async function GET/);
 assert.match(route,/forwardAdminJson\(request, "\/admin\/finance\/refund-reconciliation"\)/);
 assert.doesNotMatch(route,/export async function POST|fetch\(|authorization:|process\.env/);
});
test('Finance UI includes a discoverable navigation link to the isolated refund inbox',()=>{
 assert.match(finance,/href="\/finance\/refund-reconciliation"/);
 assert.match(finance,/refundLinkCopy\[locale\]/);
 assert.match(page,/AppShell active="05"/);
 assert.match(page,/RefundReconciliation/);
});
test('all four supported locales are covered, with RTL for Arabic',()=>{
 for(const key of ['en:','es:','fr:','ar:']) assert.ok(ui.includes(key),key);
 assert.match(ui,/locale === "ar" \? "rtl" : "ltr"/);
 assert.match(page,/useI18n/);
});
test('queue fetch does not post payment actions or re-drive refunds',()=>{
 assert.match(ui,/fetch\("\/api\/admin\/finance\/refund-reconciliation", \{ cache: "no-store" \}\)/);
 assert.doesNotMatch(ui,/method: "POST"|REFUND_PAYMENT|settleSuccessfulRefund|paymentMethodToken/);
 assert.doesNotMatch(ui,/crypto\.randomUUID|idempotencyKey/);
});
test('queue prominently states that verification must be external before settlement',()=>{
 assert.match(ui,/READ-ONLY|Read-only queue/);
 assert.match(ui,/Verify the refund status with the payment provider/);
 assert.match(ui,/Comprueba el estado con el proveedor de pagos/);
 assert.match(ui,/VERIFY_PSP_OUTCOME_BEFORE_SETTLEMENT/);
});
test('truncated server data cannot silently appear complete',()=>{
 assert.match(ui,/inbox\.hasMore/);
 assert.match(ui,/totalPending/);
 assert.match(ui,/AdminPagination/);
 assert.match(ui,/paginateItems\(inbox\.rows, page, pageSize\)/);
});
test('screen never renders provider refund identifiers or PSP secrets verbatim',()=>{
 assert.match(ui,/gatewayReferenceRecorded/);
 assert.doesNotMatch(ui,/item\.gatewayRefundRef|item\.idempotencyKey|item\.patientEmail|item\.paymentMethodToken/);
 assert.match(ui,/role="alert"/);
});
