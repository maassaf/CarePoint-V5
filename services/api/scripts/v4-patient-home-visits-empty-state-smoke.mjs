import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-structure regression only: not a Dart parser or Flutter widget/click test.
// Break caught: nesting the sole Visits action inside the non-null visit spread
// hides it when no future appointment exists (including historical-only visits).
const source = readFileSync(
  new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url),
  'utf8',
);
const start = source.indexOf('Widget _visitReminderCard()');
assert.ok(start >= 0, 'Visit reminder card must exist');
const bodyStart = source.indexOf('{', start);
const card = source.slice(bodyStart, matchingClose(source, bodyStart) + 1);
const childrenStart = card.indexOf('[', card.indexOf('children:'));
assert.ok(childrenStart >= 0, 'Visit card children must exist');
const childrenEnd = matchingClose(card, childrenStart);
const children = card.slice(childrenStart + 1, childrenEnd);
assert.match(children, /if\s*\(visit\s*==\s*null\)\s*Text\(t\('noUpcomingVisit'\)\)\s*else\s*\.\.\.\[/,
  'Keep localized empty state and conditional appointment details');
const elseStart = children.indexOf('[', children.indexOf('else'));
const elseEnd = matchingClose(children, elseStart);
const buttons = [...children.matchAll(/OutlinedButton\.icon\s*\(/g)];
assert.equal(buttons.length, 1, 'Visit card must have exactly one Visits action');
const buttonStart = buttons[0].index;
assert.ok(buttonStart > elseEnd,
  'Open Visits must follow the closed appointment-details spread so it is available with no upcoming visit');
const afterDetails = children.slice(elseEnd + 1, buttonStart);
assert.match(afterDetails, /^\s*,\s*const\s+SizedBox\(height:\s*10\),\s*$/,
  'The spacer and action must be unconditional sibling children');
const buttonOpen = children.indexOf('(', buttonStart);
const buttonEnd = matchingClose(children, buttonOpen);
const button = children.slice(buttonOpen, buttonEnd + 1);
assert.match(button, /onPressed:\s*widget\.onOpenVisits\s*,/,
  'Keep the existing Visits callback enabled');
assert.match(button, /icon:\s*const\s+Icon\(Icons\.open_in_new_outlined\)/);
assert.match(button, /label:\s*Text\(t\('openVisits'\)\)/,
  'Keep the localized Visits label');
assert.match(children.slice(buttonEnd + 1), /^\s*,\s*$/,
  'Visits action must remain a direct final card child');
console.log('PASS: Patient Home Visits action is outside conditional details, exactly once (source structure only; Flutter/widget/navigation UAT NOT_RUN)');

// Match nested (), [] and {} while ignoring quoted text and comments. Limited to
// the current card syntax: this deliberately does not evaluate Dart or data.
function matchingClose(text, open) {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  assert.ok(pairs[text[open]], 'Expected an opening Dart delimiter');
  const stack = [];
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      const quote = c;
      for (i++; i < text.length; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === quote) break;
      }
    } else if (text.startsWith('//', i)) {
      const end = text.indexOf('\n', i + 2);
      i = end < 0 ? text.length : end;
    } else if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i + 2);
      assert.ok(end >= 0, 'Unterminated Dart comment');
      i = end + 1;
    } else if (pairs[c]) {
      stack.push(pairs[c]);
    } else if (')]}'.includes(c)) {
      assert.equal(c, stack.pop(), 'Dart delimiters must balance');
      if (stack.length === 0) return i;
    }
  }
  assert.fail('Unclosed Dart delimiter');
}
