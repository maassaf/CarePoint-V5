'use strict';

// Limited Node18 source contract, not Dart/Flutter execution. The policy mirror
// is supplemental; the named source assertions below must also pass.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const authPath = fs.realpathSync(path.join(root, 'packages/mobile_core/lib/carepoint_auth.dart'));
const apiPath = fs.realpathSync(path.join(root, 'packages/mobile_core/lib/carepoint_api.dart'));
console.log(`Auth source: ${authPath}`);
console.log(`API source: ${apiPath}`);
const auth = fs.readFileSync(authPath, 'utf8');
// API assertions are deliberately limited to completeMfa below.
const apiSource = fs.readFileSync(apiPath, 'utf8');

// Preserve offsets while hiding comments and quoted strings from brace matching.
// This is a bounded source check, not a general Dart parser; ambiguity fails closed.
function lex(source) {
  let mask = '', clean = '', i = 0;
  while (i < source.length) {
    const start = i;
    if (source.startsWith('//', i)) {
      i = source.indexOf('\n', i);
      if (i < 0) i = source.length;
      const blank = source.slice(start, i).replace(/[^\n]/g, ' ');
      mask += blank; clean += blank;
    } else if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2);
      assert.notEqual(end, -1, 'unterminated comment');
      i = end + 2;
      const blank = source.slice(start, i).replace(/[^\n]/g, ' ');
      mask += blank; clean += blank;
    } else if (source[i] === "'" || source[i] === '"') {
      const quote = source[i++];
      const raw = start > 0 && source[start - 1] === 'r';
      assert.ok(!source.startsWith(quote + quote, i), 'triple quoted string unsupported by bounded extractor');
      let closed = false;
      while (i < source.length) {
        if (!raw && source[i] === '\\') { i += 2; continue; }
        if (source[i++] === quote) { closed = true; break; }
      }
      assert.ok(closed, 'unterminated string');
      const literal = source.slice(start, i);
      mask += literal.replace(/[^\n]/g, ' '); clean += literal;
    } else {
      mask += source[i]; clean += source[i++];
    }
  }
  return { mask, clean };
}

function block(source, signature, name, includeLiterals = false) {
  const { mask, clean } = lex(source);
  const matches = [...(includeLiterals ? clean : mask).matchAll(new RegExp(signature, 'g'))];
  assert.equal(matches.length, 1, `${name}: expected exactly one owner/signature`);
  const open = mask.indexOf('{', matches[0].index);
  let depth = 1, end = open + 1;
  for (; end < mask.length && depth; end++) {
    if (mask[end] === '{') depth++;
    if (mask[end] === '}') depth--;
  }
  assert.equal(depth, 0, `${name}: unmatched braces`);
  return clean.slice(open + 1, end - 1);
}

const owner = block(auth, 'class\\s+_CarePointLoginGateState\\s+extends\\s+State<CarePointLoginGate>\\s*\\{', 'login state');
const submit = block(owner, 'Future<void>\\s+submit\\(\\)\\s+async\\s*\\{', 'owned submit');
const ui = block(owner, 'Widget\\s+build\\(BuildContext context\\)\\s*\\{', 'owned login build');
const adoption = block(owner, 'Future<void>\\s+_adoptMfaChallenge\\(CarePointMfaRequired value\\)\\s+async\\s*\\{', 'owned challenge adoption');
const apiMethod = block(apiSource, 'Future<CarePointSession>\\s+completeMfa\\(String challengeId, String code\\)\\s+async\\s*\\{', 'API completeMfa');
const compact = (value) => value.replace(/\s+/g, '');
const busyMutation = 'setState(() { busy = true; error = null; });';
assert.equal(submit.split(busyMutation).length, 2, 'one existing busy/error mutation');
const [prefix, flow] = submit.split(busyMutation);
const busyReturn = 'if (busy) return;';
const guardSignature = 'if\\s*\\(challengeId != null\\)\\s*\\{';
function guard() { return block(prefix, guardSignature, 'MFA guard before busy mutation'); }
const invalidSignature = String.raw`if\s*\(code\.length != 6 \|\| !RegExp\(r'\^\[0-9\]\{6\}\$'\)\.hasMatch\(code\)\)\s*\{`;
const expectedInvalid = 'setState(() => error = _mfaInputFormatError(widget.locale)); return;';
const expectedGuard = "final code = mfa.text.trim(); if (code.length != 6 || !RegExp(r'^[0-9]{6}$').hasMatch(code)) { " + expectedInvalid + ' }';

test('busy_return_precedes_mutation_and_dispatch', () => {
  assert.ok(compact(prefix).startsWith(compact(busyReturn)), 'missing busy early return at submit entry');
  assert.doesNotMatch(prefix.slice(0, prefix.indexOf('if (busy)')), /setState|await|api\./);
  assert.doesNotMatch(prefix, /await|api\./);
});

test('mfa_guard_is_challenge_scoped_before_busy_and_network', () => {
  const actual = guard();
  assert.equal(compact(actual), compact(expectedGuard), 'guard must trim a string and require length 6 plus exact ASCII regex');
  assert.equal(compact(prefix), compact(busyReturn + ' if (challengeId != null) {' + expectedGuard + '}'), 'only the busy return and challenge guard precede mutation/dispatch');
});

test('invalid_format_sets_localized_error_and_returns', () => {
  const invalid = block(guard(), invalidSignature, 'invalid format branch', true);
  assert.equal(compact(invalid), compact(expectedInvalid), 'invalid format only sets existing localized error and returns');
});

test('password_login_has_no_mfa_format_requirement', () => {
  assert.equal(compact(prefix), compact(busyReturn + ' if (challengeId != null) {' + expectedGuard + '}'));
  assert.ok(compact(flow).startsWith(compact('try { final next = challengeId == null ? await api.login(email.text, password.text) : await api.completeMfa(challengeId!, mfa.text);')), 'password/MFA conditional transport and original arguments preserved');
  assert.doesNotMatch(flow, /mfa\.text\.trim\(|_mfaInputFormatError|RegExp\(|code\.length/);
});

test('shared_button_keyboard_and_challenge_paths_preserved', () => {
  assert.match(ui, /if \(challengeId == null\) \.\.\.\[/);
  assert.match(ui, /TextField\(controller: password,[^\n]*onSubmitted: \(_\) => submit\(\)/);
  assert.match(ui, /TextField\(controller: mfa, keyboardType: TextInputType\.number, maxLength: 6, onSubmitted: \(_\) => submit\(\)/);
  assert.match(ui, /FilledButton\(\s*onPressed: busy \? null : submit,/);
  assert.match(ui, /if \(enrollment\)\s*CarePointMfaSetupPanel\([\s\S]*?else\s*Text\(cpText\(locale, 'auth\.mfaPrompt'\)\)/);
  assert.match(ui, /if \(error != null\) \.\.\.\[[\s\S]*?Text\(error!, style:/);
  assert.match(adoption, /if \(value\.challengeId\.startsWith\('mfaenroll_'\)\)/);
  assert.match(adoption, /api\.beginRequiredMfaEnrollment\(value\.challengeId\)/);
  assert.match(adoption, /challengeId = value\.challengeId;/);
  assert.match(submit, /on CarePointMfaRequired catch \(value\) \{\s*await _adoptMfaChallenge\(value\);\s*\}/);
});

test('four_locale_format_copy_no_interpolation', () => {
  const helper = block(auth, 'String\\s+_mfaInputFormatError\\(CarePointLocale locale\\)\\s*=>\\s*switch\\s*\\(locale\\)\\s*\\{', 'format helper');
  const messages = [
    ['en', 'Enter the 6-digit code (0–9).'],
    ['ar', 'أدخل الرمز المكوّن من 6 أرقام (0–9).'],
    ['fr', 'Saisissez le code à 6 chiffres (0–9).'],
    ['es', 'Introduce el código de 6 dígitos (0–9).'],
  ];
  assert.equal(helper.trim(), messages.map(([locale, text]) => `CarePointLocale.${locale} => '${text}',`).join('\n  '));
  assert.doesNotMatch(helper, /\$|mfa\.text|challengeId/);
});

test('api_transport_unchanged', () => {
  assert.equal(compact(apiMethod), compact("final result = await _send('POST', '/iam/mfa/verify', body: {'challengeId': challengeId, 'code': code.trim()}, authenticated: false, retryAuth: false); await _captureTokens(_asMap(result)); return CarePointSession(account: await me(), api: this);"));
});

test('supplemental_mirrored_policy_vectors_NOT_DART_EXECUTION', () => {
  const vectors = [
    ['', false], [' \t\n', false], ['0', false], ['01', false],
    ['012', false], ['0123', false], ['01234', false], ['0123456', false],
    ['abcdef', false], ['01234a', false], ['012-45', false], ['012 45', false],
    ['٠١٢٣٤٥', false], ['０１２３４５', false], ['01234\n5', false],
    ['000000', true], ['012345', true], [' \t012345 \n', true], ['012345\n', true],
  ];
  for (const [index, [input, expected]] of vectors.entries()) {
    const code = input.trim();
    const actual = code.length === 6 && /^[0-9]{6}$/.test(code);
    assert.equal(actual, expected, `synthetic policy vector ${index}`);
  }
});
