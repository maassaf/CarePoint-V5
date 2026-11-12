// Source-extracted administrative presentation test; no Nest/Prisma/HTTP or patient data.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require(process.env.TYPESCRIPT_PATH || 'typescript');
const file = readFileSync(new URL('../src/modules/admin-provider-administration/admin-provider-administration.module.ts', import.meta.url), 'utf8');
const guard = readFileSync(new URL('../src/security/provider-operational-credential.service.ts', import.meta.url), 'utf8');
const before = '  private presentProvider(provider: any, warningDays: number[], detailed = false) {';
const after = '\n  private effectiveCredentialStatus(';
assert.equal(file.split(before).length, 2, 'unique administrative method');
assert.equal(file.split(after).length, 2, 'unique adjacent method');
const method = file.slice(file.indexOf(before), file.indexOf(after, file.indexOf(before))).trim();

function presenter(methodSource = method) {
  const tsSource = 'class Harness {\n' + methodSource +
    '\n effectiveCredentialStatus(credential: any) { return credential.effectiveStatus || "VALID"; }\n}';
  const out = ts.transpileModule(tsSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    reportDiagnostics: true
  });
  assert.equal((out.diagnostics || []).filter(item=>item.category===ts.DiagnosticCategory.Error).length, 0);
  const ctor = vm.runInNewContext(out.outputText + '\nHarness;', {
    jsonStringArray(value) { return Array.isArray(value) ? value : []; },
    DAY_MS: 24 * 60 * 60 * 1000, Date, Set, Array, Math
  });
  return new ctor();
}
function provider(category, role = 'OTHER_PROVIDER', credentials = []) {
  return {
    class: role,
    status: 'ACTIVE',
    user: { status: 'ACTIVE' },
    otherProviderProfile: role === 'DOCTOR' ? null : { category },
    credentials,
  };
}
const view = (raw) => presenter().presentProvider(raw, [30]);
test('ADMIN detects inactive Other Provider category as operationally blocked (SEC/ADM-01)', () => {
  const result = view(provider({ active: false, requiredCredentialTypes: [] }));
  assert.equal(result.operationallyBlocked, true);
  assert.ok(result.operationalBlockReasons.includes('PROVIDER_CATEGORY_NOT_ACTIVE'));
});
test('ADMIN treats missing category as blocked, matching runtime guard', () => {
  const result = view(provider(null));
  assert.equal(result.operationallyBlocked, true);
  assert.ok(result.operationalBlockReasons.includes('PROVIDER_CATEGORY_NOT_ACTIVE'));
});
test('active category without required credentials is not falsely blocked', () => {
  const result = view(provider({ active: true, requiredCredentialTypes: [] }));
  assert.equal(result.operationallyBlocked, false);
  assert.deepEqual(Array.from(result.operationalBlockReasons), []);
});
test('active category still blocks missing credentials', () => {
  const result = view(provider({ active: true, requiredCredentialTypes: ['other-license'] }));
  assert.equal(result.operationallyBlocked, true);
  assert.ok(result.operationalBlockReasons.includes('REQUIRED_CREDENTIAL_NOT_CURRENT'));
  assert.ok(!result.operationalBlockReasons.includes('PROVIDER_CATEGORY_NOT_ACTIVE'));
});
test('doctor with valid medical license is independent of category state', () => {
  const result = view(provider(null, 'DOCTOR', [{ type: 'medical-license', effectiveStatus: 'VALID' }]));
  assert.equal(result.operationallyBlocked, false);
  assert.ok(!result.operationalBlockReasons.includes('PROVIDER_CATEGORY_NOT_ACTIVE'));
});
test('doctor without medical license remains blocked', () => {
  const result = view(provider(null, 'DOCTOR'));
  assert.equal(result.operationallyBlocked, true);
  assert.ok(result.operationalBlockReasons.includes('REQUIRED_CREDENTIAL_NOT_CURRENT'));
});
test('disabled account and disabled provider still block', () => {
  const acc = provider({ active: true, requiredCredentialTypes: [] });
  acc.user.status = 'DISABLED';
  assert.ok(view(acc).operationalBlockReasons.includes('ACCOUNT_NOT_ACTIVE'));
  const blocked = provider({ active: true, requiredCredentialTypes: [] });
  blocked.status = 'SUSPENDED';
  assert.ok(view(blocked).operationalBlockReasons.includes('PROVIDER_NOT_ACTIVE'));
});
test('runtime credential access guard blocks inactive category with the same reason', () => {
  assert.match(guard, /principal\.role === "OTHER_PROVIDER" && !provider\.otherProviderProfile\?\.category\?\.active/);
  assert.match(guard, /"PROVIDER_CATEGORY_NOT_ACTIVE"/);
});
test('test catches removal of category-specific administrative blocking', () => {
  const deletion = method.replace(' || categoryInactive', '');
  assert.notEqual(deletion, method, 'mutation target must exist after fix');
  const result = presenter(deletion).presentProvider(provider({ active: false, requiredCredentialTypes: [] }), [30]);
  assert.equal(result.operationallyBlocked, false, 'mutated negative control must recreate bug');
});
