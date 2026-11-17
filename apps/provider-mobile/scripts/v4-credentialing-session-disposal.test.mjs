import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const access = readFileSync(fileURLToPath(new URL('../lib/provider_access.dart', import.meta.url)), 'utf8');
const main = readFileSync(fileURLToPath(new URL('../lib/main.dart', import.meta.url)), 'utf8');

function section(start, end) {
  const from = access.indexOf(start);
  const to = access.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, 'Expected source boundaries must exist');
  return access.slice(from, to);
}

test('credentialing screen provides a direct sign-out action before refresh', () => {
  const credentialing = section('Widget _credentialingScaffold()', 'Widget _statusCard(');
  const logout = credentialing.indexOf('IconButton(onPressed: widget.onSignOut');
  const refresh = credentialing.indexOf('IconButton(onPressed: refresh');
  assert.ok(logout >= 0 && refresh > logout);
  assert.match(credentialing, /tooltip: _t\('signOut'\), icon: const Icon\(Icons\.logout_rounded\)/);
});

test('the authenticated entry enforces OTHER_PROVIDER role and passes sign-out through', () => {
  assert.ok(main.includes("expectedRole: 'OTHER_PROVIDER'"));
  assert.ok(main.includes('onSignOut: signOut'));
});

test('credential PDF picker ignores completion after dialog disposal', () => {
  assert.match(access, /await pickCarePointCredentialPdfs\(maxFiles: remaining\);\s*if \(!context\.mounted\) return;\s*if \(picked\.isNotEmpty\)/);
});

test('cancelled or disposed dialogs cannot submit credentials', () => {
  assert.ok(access.includes('if (accepted != true || !mounted) {'));
  assert.ok(access.includes('if (confirmed != true || !mounted) return;'));
});

test('asynchronous credential API completion does not update a disposed page', () => {
  const operation = section('Future<void> _run(', 'Widget _section(');
  assert.match(operation, /await operation\(\);\s*if \(!mounted\) return;\s*_snack\(success\)/);
});

test('sign-out text is localized across EN, AR, FR and ES', () => {
  for (const value of ['Sign out', 'تسجيل الخروج', 'Se déconnecter', 'Cerrar sesión']) {
    assert.ok(access.includes("'signOut': '" + value + "'"));
  }
  assert.ok(!access.includes("tooltip: 'Sign out'"));
});
