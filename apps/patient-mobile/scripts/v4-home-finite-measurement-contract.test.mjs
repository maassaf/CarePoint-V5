// Source contracts only: does not execute Dart, render Flutter, or call the API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../lib/patient_home.dart', import.meta.url), 'utf8');

function uniqueIndex(text, marker) {
  const start = text.indexOf(marker);
  assert.notEqual(start, -1, 'Missing source boundary: ' + marker);
  assert.equal(text.indexOf(marker, start + marker.length), -1,
    'Ambiguous source boundary: ' + marker);
  return start;
}

// Small fail-closed scanner for this bounded method, not a general Dart parser.
// Comments, triple strings and string interpolation require explicit review.
function quotedEnd(text, start) {
  const quote = text[start];
  assert.notEqual(text.slice(start, start + 3), quote.repeat(3), 'Unsupported triple string');
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    assert.notEqual(text.slice(i, i + 2), '$' + '{', 'Unsupported string interpolation');
    if (text[i] === quote) return i;
  }
  assert.fail('Unterminated string');
}

function balancedEnd(text, start) {
  const closing = { '(': ')', '[': ']', '{': '}' };
  assert.ok(Object.hasOwn(closing, text[start]), 'Expected opening delimiter');
  const stack = [];
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" || char === '"') { i = quotedEnd(text, i); continue; }
    assert.ok(!['//', '/*'].includes(text.slice(i, i + 2)), 'Unsupported comment');
    if (Object.hasOwn(closing, char)) stack.push(closing[char]);
    else if (')]}'.includes(char)) {
      assert.equal(char, stack.pop(), 'Mismatched delimiter at ' + i);
      if (stack.length === 0) return i;
    }
  }
  assert.fail('Unclosed delimiter');
}

function compact(text) {
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "'" || text[i] === '"') {
      const end = quotedEnd(text, i);
      result += text.slice(i, end + 1);
      i = end;
    } else {
      assert.ok(!['//', '/*'].includes(text.slice(i, i + 2)), 'Unsupported comment');
      if (!/\s/.test(text[i])) result += text[i];
    }
  }
  return result;
}

function method(text) {
  const marker = 'Future<void> _recordMeasurement(Map<String, dynamic> initialMetric) async {';
  const start = uniqueIndex(text, marker);
  const open = start + marker.length - 1;
  const bounded = text.slice(open, open + 16000);
  return bounded.slice(1, balancedEnd(bounded, 0));
}

function saveContract(text) {
  const body = method(text);
  const parse = 'final value = double.tryParse(valueController.text.trim());';
  const anchor = uniqueIndex(body, parse);
  const prefix = 'onPressed: () {';
  const callbackStart = body.lastIndexOf(prefix, anchor);
  assert.ok(callbackStart >= 0, 'Missing Save callback');
  const open = callbackStart + prefix.length - 1;
  const end = balancedEnd(body, open);
  assert.equal(body.slice(open + 1, anchor).trim(), '', 'Parse must start Save callback');
  assert.ok(anchor < end, 'Parse must be inside Save callback');
  const callback = body.slice(open + 1, end);
  assert.match(body.slice(end + 1), /^\s*,\s*child:\s*Text\(t\('save'\)\)/,
    'Parsed callback must be the Save action');
  const afterParse = callback.trimStart().slice(parse.length).trim();
  assert.ok(afterParse.startsWith('if ('), 'Expected immediate rejection guard');
  const conditionOpen = afterParse.indexOf('(');
  const conditionEnd = balancedEnd(afterParse, conditionOpen);
  const condition = compact(afterParse.slice(conditionOpen + 1, conditionEnd));
  assert.ok(condition.split('||').includes('!value.isFinite'),
    'Save rejection guard must include !value.isFinite before success pop');
  assert.equal(condition, 'value==null||!value.isFinite||unitCode.isEmpty||metricCode.isEmpty',
    'Keep existing invalid selections and no new range rules');
  const rejection = afterParse.slice(conditionEnd + 1).trimStart();
  assert.equal(rejection[0], '{', 'Expected rejection block');
  const rejectionEnd = balancedEnd(rejection, 0);
  assert.equal(compact(rejection.slice(1, rejectionEnd)),
    "setLocal(()=>validation=t('invalidMeasurement'));return;",
    'Preserve localized error and early return without closing dialog');
  assert.equal(compact(rejection.slice(rejectionEnd + 1)),
    'Navigator.pop(dialogContext,true);',
    'Only successful acceptance may follow rejection');
}

test('Save rejects non-finite values before accepted pop with existing localized early return', () => {
  saveContract(source);
});

test('Accepted measurement reparses and forwards original fields after disposing controller', () => {
  const body = method(source);
  const start = uniqueIndex(body, 'final value = double.parse(valueController.text.trim());');
  const call = uniqueIndex(body, 'await api.recordPatientObservation(');
  assert.ok(start < call, 'Accepted parse must precede API call');
  assert.equal(compact(body.slice(start, call)),
    'finalvalue=double.parse(valueController.text.trim());valueController.dispose();' +
    'finalmetricSelectionGeneration=_metricSelectionGeneration;try{');
  const open = call + 'await api.recordPatientObservation'.length;
  const end = balancedEnd(body, open);
  assert.equal(compact(body.slice(open + 1, end)),
    "code:metricCode,value:value,unitCode:unitCode,observedAt:DateTime.now()," +
    "glucoseContext:metricCode.toUpperCase().contains('GLUCOSE')?glucoseContext:null,");
});

test('Cancel closes as false and non-accepted dialog disposes and returns before recording', () => {
  const body = method(source);
  uniqueIndex(body, 'onPressed: () => Navigator.pop(dialogContext, false),');
  assert.match(body, /onPressed: \(\) => Navigator\.pop\(dialogContext, false\),\s*child: Text\(t\('cancel'\)\)/);
  const start = uniqueIndex(body, 'if (accepted != true)');
  const open = body.indexOf('{', start);
  const end = balancedEnd(body, open);
  assert.equal(compact(body.slice(open + 1, end)), 'valueController.dispose();return;');
  const parse = uniqueIndex(body, 'final value = double.parse(valueController.text.trim());');
  assert.ok(end < parse, 'Cancellation must return before accepted parse and API');
  assert.equal(body.slice(end + 1, parse).trim(), '', 'Accepted parse immediately follows cancel gate');
});

if (process.argv.includes('--tamper-probe')) {
  test('In-memory removal of finite guard is rejected by the same Save contract', () => {
    saveContract(source);
    uniqueIndex(method(source), '!value.isFinite');
    const mutated = source.replace(' || !value.isFinite', '');
    assert.notEqual(mutated, source, 'Mutation must actually remove the finite guard');
    assert.throws(() => saveContract(mutated),
      /Save rejection guard must include !value\.isFinite before success pop/);
  });
}
