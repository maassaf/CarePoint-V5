import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const source = readFileSync('apps/patient-mobile/lib/patient_home.dart', 'utf8');
function section(s, start, end) {
  assert.equal(s.split(start).length, 2, `unique start: ${start}`);
  const tail = s.split(start)[1];
  assert.equal(tail.split(end).length, 2, `unique end: ${end}`);
  return tail.split(end)[0];
}
const copy = {
  en: ['Loading medication reminders…', 'Medication reminders are unavailable right now.'],
  es: ['Cargando recordatorios de medicación…', 'Los recordatorios de medicación no están disponibles en este momento.'],
  fr: ['Chargement des rappels de médicaments…', 'Les rappels de médicaments sont indisponibles pour le moment.'],
  ar: ['جارٍ تحميل تذكيرات الأدوية…', 'تذكيرات الأدوية غير متاحة حاليًا.'],
};
function contract(s) {
  const card = section(s, '  Widget _medicationReminderCard() {', '  Widget _vitalsChartCard() {');
  assert.doesNotMatch(card, /\/\*|\/\//, 'card contract rejects comments');
  assert.match(card, /reminders\.where\(\(item\) => item\['enabled'\] == true\)/);
  assert.match(card, /if \(!_appointmentSnapshotReady\)\s*Text\(t\(loading \? 'medicationRemindersLoading' : 'medicationRemindersUnavailable'\)\)\s*else if \(enabled\.isEmpty\)\s*Text\(t\('noMedicationReminders'\)\)\s*else \.\.\.\[/);
  assert.doesNotMatch(card, /chartLoading|chartError/);
  assert.match(card, /\$\{enabled\.length\} \$\{t\('activeReminders'\)\}/);
  assert.match(card, /enabled\.take\(3\)/);
  assert.match(card, /times\.isEmpty \? t\('reminderConfigured'\) : times\.join\(' · '\)/);
  assert.match(card, /\}\),\s*\],\s*const SizedBox\(height: 10\),\s*OutlinedButton\.icon\(/);
  assert.match(card, /textDirection: widget\.locale\.textDirection,[\s\S]*PatientMedicationRemindersPage\(\s*session: widget\.session,\s*locale: widget\.locale,[\s\S]*\)\.then\(\(_\) => _load\(\)\)/);
  assert.match(card, /label: Text\(t\('manageReminders'\)\)/);
  assert.match(card, /OutlinedButton\.icon\(\s*onPressed: \(\) => Navigator\.push<void>\(/);
  const load = section(s, '  Future<void> _load() async {', '  Future<void> _loadMeasurements(String code) async {');
  assert.doesNotMatch(load, /\/\*|\/\//, 'load contract rejects comments');
  assert.match(load, /final generation = \+\+_loadGeneration;/);
  assert.equal((load.match(/_appointmentSnapshotReady\s*=\s*true\s*;/g) || []).length, 1, 'one readiness publication');
  assert.match(s, /bool loading = true;\s*bool _appointmentSnapshotReady = false;/);
  assert.match(load, /loading = true;\s*_appointmentSnapshotReady = false;\s*error = null;[\s\S]*Future\.wait<dynamic>/);
  assert.match(load, /if \(!mounted \|\| generation != _loadGeneration\) return;[\s\S]*reminders = nextReminders;[\s\S]*_appointmentSnapshotReady = true;[\s\S]*await _loadMeasurements\(nextMetric\)/);
  assert.match(load, /catch \(value\) \{\s*if \(mounted && generation == _loadGeneration\)[\s\S]*finally \{\s*if \(mounted && generation == _loadGeneration\)/);
  const maps = section(s, 'String patientHomeText(CarePointLocale locale, String key) {', 'Map<String, dynamic> _map(dynamic value) {');
  assert.doesNotMatch(maps, /\/\*|\/\//, 'locale contract rejects comments');
  for (const [locale, values] of Object.entries(copy)) {
    const matches = [...maps.matchAll(new RegExp(`CarePointLocale\\.${locale}: \\{([\\s\\S]*?)\\n    \\},`, 'g'))];
    assert.equal(matches.length, 1, `${locale} map unique`);
    for (const [i, key] of ['medicationRemindersLoading', 'medicationRemindersUnavailable'].entries()) {
      const lines = matches[0][1].split('\n').filter(line => line.trimStart().startsWith(`'${key}':`));
      assert.deepEqual(lines.map(line => line.trim()), [`'${key}': '${values[i]}',`]);
    }
  }
}
test('medication source contract: exclusive readiness branch, locale and lifecycle', () => contract(source));
const mutations = [
    ["if (!_appointmentSnapshotReady)", "if (true)"],
    ["else if (enabled.isEmpty)", "if (enabled.isEmpty)"],
    ["if (!_appointmentSnapshotReady)", "if (enabled.isEmpty)"],
    ["if (!_appointmentSnapshotReady)", "if (loading)"],
    ["if (!_appointmentSnapshotReady)", "if (!_appointmentSnapshotReady || chartLoading)"],
    ["      _appointmentSnapshotReady = false;", "      _appointmentSnapshotReady = true;"],
    ["if (!mounted || generation != _loadGeneration) return;", "if (!mounted) return;"],
    ["reminders = nextReminders;", "_appointmentSnapshotReady = true;"],
    ["'medicationRemindersLoading': 'Loading medication reminders…',", ""],
    ["}),\n            ],\n            const SizedBox(height: 10),\n            OutlinedButton.icon(", "}),\n            ],\n            if (_appointmentSnapshotReady) OutlinedButton.icon("],
    ["      final values = await Future.wait<dynamic>([", "      _appointmentSnapshotReady = true;\n      final values = await Future.wait<dynamic>(["],
    ["final generation = ++_loadGeneration;", "final generation = _loadGeneration;"],
    ["onPressed: () => Navigator.push<void>(", "onPressed: null, // () => Navigator.push<void>("],
    ["      'medicationRemindersLoading': 'Chargement des rappels de médicaments…',", "      /*\n      'medicationRemindersLoading': 'Chargement des rappels de médicaments…',\n      */"],
];
for (const [before, after] of mutations) {
  test(`source mutation rejected: ${before}`, () => {
    const start = source.indexOf('  Widget _medicationReminderCard() {');
    const end = source.indexOf('  Widget _vitalsChartCard() {');
    const isCardMutation = before === 'if (!_appointmentSnapshotReady)' || before.startsWith('else if') || before.startsWith('}),');
    const changed = isCardMutation
      ? source.slice(0, start) + source.slice(start, end).replace(before, after) + source.slice(end)
      : source.replace(before, after);
    assert.notEqual(changed, source, `mutation applied: ${before}`);
    assert.throws(() => contract(changed), undefined, `mutation rejected: ${before}`);
  });
}
test('labeled JavaScript state model (not Dart execution)', () => {
  const state = (ready, loading, enabled) => !ready ? (loading ? 'loading' : 'unavailable') : enabled ? 'populated' : 'empty';
  for (const [label, ready, loading, enabled, expected] of [
    ['initial pending', false, true, 0, 'loading'], ['refresh retains data', false, true, 2, 'loading'],
    ['failed refresh', false, false, 2, 'unavailable'], ['ready empty', true, false, 0, 'empty'],
    ['ready with chart pending or failed', true, true, 2, 'populated'], ['refresh succeeds', true, false, 2, 'populated'],
  ]) assert.equal(state(ready, loading, enabled), expected, label);
  let generation = 1, ready = false;
  const accept = candidate => { if (candidate === generation) ready = true; };
  generation++; accept(1); assert.equal(ready, false, 'stale result cannot publish'); accept(2); assert.equal(ready, true);
});
