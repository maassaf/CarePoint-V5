import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('admin decline compensation page has an authenticated read-only proxy', () => {
  const route = file('../app/api/admin/finance/decline-compensations/route.ts');
  assert.match(route, /forwardAdminJson\(request, "\/admin\/finance\/decline-compensations"\)/);
  assert.match(route, /export async function GET\(/);
  assert.doesNotMatch(route, /export async function (POST|PUT|PATCH|DELETE)\(/);
});

test('finance workspace has a direct visible link to compensation exceptions', () => {
  const source = file('../components/FinanceOperations.tsx');
  assert.match(source, /href="\/finance\/decline-compensations"/);
});

test('admin triage screen supports EN ES FR AR, RTL and does not expose manual money mutation', () => {
  const page = file('../app/finance/decline-compensations/page.tsx');
  const component = file('../components/ProfessionalDeclineCompensations.tsx');
  assert.match(page, /ProfessionalDeclineCompensations/);
  for (const locale of ['en', 'es', 'fr', 'ar']) assert.match(component, new RegExp(`\\b${locale}:\\s*\\{`));
  assert.match(component, /locale === "ar" \? "rtl" : "ltr"/);
  assert.match(component, /fetch\("\/api\/admin\/finance\/decline-compensations", \{ cache: "no-store" \}\)/);
  assert.doesNotMatch(component, /method:\s*["'](POST|PUT|PATCH|DELETE)["']/);
  assert.match(component, /<AdminPagination/);
});
