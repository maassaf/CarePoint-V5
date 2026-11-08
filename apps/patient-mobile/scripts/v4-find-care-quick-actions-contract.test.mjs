// Source characterization only: no Flutter rendering, navigation or live booking UAT.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../lib/main.dart', import.meta.url), 'utf8');

function uniqueIndex(text, marker) {
  const index = text.indexOf(marker);
  assert.notEqual(index, -1, `Missing source boundary: ${marker}`);
  assert.equal(text.indexOf(marker, index + marker.length), -1,
    `Repeated source boundary: ${marker}`);
  return index;
}

function region(text, start, end) {
  const from = uniqueIndex(text, start);
  const to = uniqueIndex(text, end);
  assert.ok(from < to, `Out-of-order source boundaries: ${start} / ${end}`);
  return text.slice(from, to).trim();
}

// Deliberately small, fail-closed scanner for these bounded Dart expressions.
// Comments, triple strings and interpolated expressions need an explicit review,
// not a permissive fallback that might accept an unrelated marker or comma.
function quotedEnd(text, start) {
  const quote = text[start];
  assert.notEqual(text.slice(start, start + 3), quote.repeat(3),
    'Unsupported triple-quoted string in contracted expression');
  for (let i = start + 1; i < text.length; i += 1) {
    if (text[i] === '\\') { i += 1; continue; }
    assert.notEqual(text.slice(i, i + 2), '${',
      'Unsupported interpolated expression in contracted string');
    if (text[i] === quote) return i;
  }
  assert.fail('Unterminated string in contracted expression');
}

function rejectComment(text, index) {
  assert.ok(text.slice(index, index + 2) !== '//' &&
    text.slice(index, index + 2) !== '/*',
  'Comments in contracted expressions require explicit review');
}

const closing = { '(': ')', '[': ']', '{': '}' };
function balancedEnd(text, start) {
  assert.ok(Object.hasOwn(closing, text[start]), 'Expected opening delimiter');
  const stack = [];
  for (let i = start; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" || char === '"') { i = quotedEnd(text, i); continue; }
    rejectComment(text, i);
    if (Object.hasOwn(closing, char)) stack.push(closing[char]);
    else if (')]}'.includes(char)) {
      assert.equal(char, stack.pop(), `Unbalanced delimiter at offset ${i}`);
      if (stack.length === 0) return i;
    }
  }
  assert.fail('Unclosed delimiter in contracted expression');
}

function parts(text) {
  const result = [];
  let from = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "'" || char === '"') { i = quotedEnd(text, i); continue; }
    rejectComment(text, i);
    if (Object.hasOwn(closing, char)) i = balancedEnd(text, i);
    else if (')]}'.includes(char)) assert.fail('Unexpected closing delimiter');
    else if (char === ',') {
      assert.ok(text.slice(from, i).trim(), 'Empty source entry');
      result.push(text.slice(from, i).trim());
      from = i + 1;
    }
  }
  if (text.slice(from).trim()) result.push(text.slice(from).trim());
  return result;
}

function call(text, name) {
  const start = uniqueIndex(text, `${name}(`);
  const open = start + name.length;
  return text.slice(start, balancedEnd(text, open) + 1);
}

function argument(expression, name) {
  const open = expression.indexOf('(');
  assert.ok(open > 0, 'Expected constructor or method call');
  assert.equal(balancedEnd(expression, open), expression.length - 1,
    'Unexpected trailing constructor source');
  const matches = parts(expression.slice(open + 1, -1))
    .filter((part) => part.startsWith(`${name}:`));
  assert.equal(matches.length, 1, `Expected one ${name} argument`);
  return matches[0].slice(name.length + 1).trim();
}

function listEntries(expression) {
  assert.equal(expression[0], '[', 'Expected a Dart collection');
  assert.equal(balancedEnd(expression, 0), expression.length - 1,
    'Unexpected trailing collection source');
  return parts(expression.slice(1, -1));
}

function gateEntries(expression, condition) {
  const prefix = `if (${condition}) ...`;
  assert.ok(expression.startsWith(prefix), `Expected independent ${condition} gate`);
  return listEntries(expression.slice(prefix.length).trim());
}

function compact(text) {
  let result = '';
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === "'" || text[i] === '"') {
      const end = quotedEnd(text, i);
      result += text.slice(i, end + 1);
      i = end;
    } else {
      rejectComment(text, i);
      if (!/\s/.test(text[i])) result += text[i];
    }
  }
  return result;
}
function sameSource(actual, expected, message) {
  assert.equal(compact(actual), compact(expected), message);
}

const homeMarker = 'Widget _homeQuickActions()';
const findMarker = 'Widget _findCareQuickActions()';
const sharedMarker = 'Widget _patientQuickActions(';
const accountMarker = 'Widget accountTab()';

function quickActions() {
  const helper = region(source, sharedMarker, accountMarker);
  assert.match(helper, /^Widget _patientQuickActions\(\{required bool includeCommunications\}\) => LayoutBuilder\(/);
  const layout = call(helper, 'LayoutBuilder');
  assert.equal(helper.slice(helper.indexOf(layout) + layout.length).trim(), ';',
    'Shared helper must return only the bounded LayoutBuilder');
  const builder = argument(layout, 'builder');
  assert.ok(builder.startsWith('(context, constraints) {'), 'Expected layout builder callback');
  const open = builder.indexOf('{');
  assert.equal(balancedEnd(builder, open), builder.length - 1,
    'Unexpected trailing builder callback source');
  const wrap = call(builder, 'Wrap');
  sameSource(builder.slice(builder.indexOf(wrap) + wrap.length), '; }',
    'Wrap must be the builder return, with no trailing fallback');
  assert.ok(builder.slice(0, builder.indexOf(wrap)).trimEnd().endsWith('return'),
    'Quick-action Wrap must be returned');
  const entries = listEntries(argument(wrap, 'children'));
  assert.equal(entries.length, 3, 'Expected transport gate, communications gate and independent availability');
  return { helper, builder, wrap, entries };
}

test('Home enables communications and Find Care disables them through the required shared helper', () => {
  sameSource(region(source, homeMarker, findMarker),
    'Widget _homeQuickActions() => _patientQuickActions(includeCommunications: true);');
  sameSource(region(source, findMarker, sharedMarker),
    'Widget _findCareQuickActions() => _patientQuickActions(includeCommunications: false);');
  quickActions();
});

test('Home and Find Care dashboard headers use only their matching quick-action wrapper', () => {
  const dashboards = region(source,
    '_withPatientContext(PatientHomeDashboard(', '_withPatientContext(CareVisitsPage(');
  uniqueIndex(dashboards, '_withPatientContext(CareDiscoveryPage(');
  const home = call(dashboards, 'PatientHomeDashboard');
  const find = call(dashboards, 'CareDiscoveryPage');
  assert.ok(dashboards.indexOf(home) < dashboards.indexOf(find), 'Home must precede Find Care');
  for (const [dashboard, wrapper, wrongWrapper, padded] of [
    [home, '_homeQuickActions', '_findCareQuickActions', false],
    [find, '_findCareQuickActions', '_homeQuickActions', true],
  ]) {
    const header = argument(dashboard, 'header');
    const column = padded ? argument(header, 'child') : header;
    assert.ok(header.startsWith(padded ? 'Padding(' : 'Column('), 'Expected header container');
    assert.ok(column.startsWith('Column('), 'Expected bounded header Column');
    const entries = listEntries(argument(column, 'children'));
    assert.equal(entries.length, 2, 'Header contains only emergency gate and matching wrapper');
    gateEntries(entries[0], 'transportModuleEnabled');
    sameSource(entries[0], `if (transportModuleEnabled) ...[
      Text(cpText(widget.locale, 'patient.emergencyHint')),
      const SizedBox(height: 8),
      PatientActiveEmergencyEntryButton(session: widget.session, locale: widget.locale,),
      const SizedBox(height: 8),
    ]`, 'Header emergency gate must not introduce alternate shortcuts');
    sameSource(entries[1], `${wrapper}()`);
    uniqueIndex(header, `${wrapper}(`);
    assert.ok(!header.includes(`${wrongWrapper}(`), 'Wrong quick-action wrapper in header');
    assert.doesNotMatch(header, /PatientNotificationCentreEntryButton\s*\(|PatientMessagesEntryButton\s*\(|_patientQuickActions\s*\(/,
      'Headers must not construct alternate communication shortcuts or bypass their wrapper');
  }
});

test('Notifications and Messages occur once inside the communication gate with session and locale', () => {
  const { helper, entries } = quickActions();
  const communications = gateEntries(entries[1], 'includeCommunications');
  assert.equal(communications.length, 2, 'Communication gate must contain exactly two shortcuts');
  sameSource(communications[0], `item(PatientNotificationCentreEntryButton(
    session: widget.session, locale: widget.locale,
    transportModuleEnabled: transportModuleEnabled,
  ))`);
  sameSource(communications[1], `item(PatientMessagesEntryButton(
    session: widget.session, locale: widget.locale,
  ))`);
  uniqueIndex(helper, 'if (includeCommunications)');
  uniqueIndex(helper, 'PatientNotificationCentreEntryButton(');
  uniqueIndex(helper, 'PatientMessagesEntryButton(');
});

test('Independent transport gate preserves emergency and scheduled callbacks while availability stays outside both gates', () => {
  const { helper, entries } = quickActions();
  const transport = gateEntries(entries[0], 'transportModuleEnabled');
  assert.equal(transport.length, 2, 'Transport gate must contain exactly two actions');
  sameSource(transport[0], `item(FilledButton.icon(
    onPressed: () => openEmergencyAmbulanceFlow(
      context, session: widget.session, locale: widget.locale,
    ),
    icon: const Icon(Icons.emergency_share_outlined),
    label: Text(cpText(widget.locale, 'patient.emergencyAction')),
  ))`);
  sameSource(transport[1], `item(OutlinedButton.icon(
    onPressed: () => Navigator.push<void>(
      context, MaterialPageRoute(
        builder: (_) => Directionality(
          textDirection: widget.locale.textDirection,
          child: PatientMedicalTransportPage(session: widget.session, locale: widget.locale,),
        ),
      ),
    ),
    icon: const Icon(Icons.local_shipping_outlined),
    label: Text(transportText(widget.locale, 'schedule')),
  ))`);
  sameSource(entries[2], `item(AvailabilityAlertEntryButton(
    session: widget.session, locale: widget.locale,
    onOpen: (requestId) => openAvailability(requestId: requestId),
  ))`);
  for (const marker of ['if (transportModuleEnabled)', 'openEmergencyAmbulanceFlow(',
    'PatientMedicalTransportPage(', 'AvailabilityAlertEntryButton(']) uniqueIndex(helper, marker);
});

test('Shared quick-action layout retains communication-dependent five-versus-three responsive columns', () => {
  const { builder, wrap } = quickActions();
  sameSource(builder.slice(0, uniqueIndex(builder, 'const spacing =')),
    '(context, constraints) {', 'No alternate branch may bypass the responsive quick actions');
  const layout = region(builder, 'const spacing =', 'return Wrap(');
  sameSource(layout, `const spacing = 10.0;
    final width = constraints.maxWidth;
    final desired = includeCommunications ? 5 : 3;
    final maxColumns = width >= 1100
      ? desired
      : width >= 680
        ? math.min(desired, 3)
        : width >= 340
          ? math.min(desired, 2)
          : 1;
    final itemWidth = (width - (maxColumns - 1) * spacing) / maxColumns;
    Widget item(Widget child) => SizedBox(width: itemWidth, child: child);`);
  sameSource(argument(wrap, 'spacing'), 'spacing');
  sameSource(argument(wrap, 'runSpacing'), 'spacing');
});
