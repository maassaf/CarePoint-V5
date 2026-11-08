import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-contract guard only: this does not execute Dart, Flutter widgets,
// futures, network requests, translations in a renderer, or navigation.
// Catches: unknown snapshots shown as empty/populated, stale refresh content,
// readiness lost to observation errors, and a missing/conditional Visits CTA.
const source = readFileSync(
  new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url),
  'utf8',
);

function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}

assert.match(source, /bool\s+_appointmentSnapshotReady\s*=\s*false\s*;/,
  'Appointment snapshot must start unknown, not as a confirmed empty schedule');

const load = section('Future<void> _load() async {', 'Future<void> _loadMeasurements(');
const states = [...load.matchAll(/setState\(\(\)\s*\{([\s\S]*?)\}\);/g)]
  .map((match) => match[1]);
assert.match(states[0] ?? '', /loading\s*=\s*true\s*;/);
assert.match(states[0] ?? '', /_appointmentSnapshotReady\s*=\s*false\s*;/,
  'Every refresh must reset readiness in the same state update as loading');
assert.match(load, /await Future\.wait<dynamic>\(\[\s*api\.myAppointments\(\),\s*api\.patientMedicationReminders\(\),\s*api\.patientObservationCatalog\(\),\s*\]\)/);
assert.match(states[1] ?? '', /appointments\s*=\s*nextAppointments;[\s\S]*reminders\s*=\s*nextReminders;[\s\S]*catalog\s*=\s*nextCatalog;[\s\S]*selectedMetric\s*=\s*nextMetric;\s*_appointmentSnapshotReady\s*=\s*true;/,
  'Only the successfully decoded/applied main batch can confirm the snapshot');
for (const decoding of ['final nextAppointments =', 'final nextReminders =', 'final nextCatalog =', 'final nextMetric =']) {
  assert.ok(load.indexOf(decoding) > load.indexOf('await Future.wait'));
  assert.ok(load.indexOf(decoding) < load.indexOf('appointments = nextAppointments;'));
}
assert.equal((source.match(/_appointmentSnapshotReady\s*=\s*true\s*;/g) ?? []).length, 1);
assert.equal((source.match(/_appointmentSnapshotReady\s*=\s*false\s*;/g) ?? []).length, 2);
assert.doesNotMatch(load.slice(load.indexOf('} catch (value)')), /_appointmentSnapshotReady/,
  'Shared catch/finally must not invalidate a successfully applied snapshot');
assert.doesNotMatch(section('Future<void> _loadMeasurements(', 'Map<String, dynamic>? get _nextAppointment'), /_appointmentSnapshotReady/,
  'Observation-history failure must leave appointment readiness alone');

const card = section('Widget _visitReminderCard() {', 'Widget _medicationReminderCard() {');
assert.match(card, /if\s*\(!_appointmentSnapshotReady\)\s*Text\(t\(loading\s*\?\s*'visitLoading'\s*:\s*'visitUnavailable'\)\)\s*else if\s*\(visit == null\)\s*Text\(t\('noUpcomingVisit'\)\)\s*else\s*\.\.\.\[/,
  'Unknown snapshot must gate BOTH empty and populated visit branches');
assert.doesNotMatch(card, /\berror\b/,
  'Shared observation error must not control appointment availability');
assert.match(card, /service\['name'\]\?\.toString\(\) \?\? t\('appointment'\)/);
assert.match(card, /provider\['displayName'\]\?\.toString\(\) \?\? ''/);
assert.match(card, /startsAt == null \? '—' : _dateTime\(startsAt\)/);
assert.equal((card.match(/onPressed:\s*widget\.onOpenVisits/g) ?? []).length, 1);
assert.equal((card.match(/t\('openVisits'\)/g) ?? []).length, 1);
assert.match(card, /\],\s*const SizedBox\(height: 10\),\s*OutlinedButton\.icon\(\s*onPressed: widget\.onOpenVisits,\s*icon: const Icon\(Icons\.open_in_new_outlined\),\s*label: Text\(t\('openVisits'\)\),\s*\),\s*\],/,
  'Open Visits must remain once, outside every conditional content branch');

const text = section('String patientHomeText(', 'Map<String, dynamic> _map(');
const labels = new Map([['visitLoading', new Set()], ['visitUnavailable', new Set()]]);
for (const locale of ['en', 'es', 'fr', 'ar']) {
  const block = text.match(new RegExp(`CarePointLocale\\.${locale}: \\{([\\s\\S]*?)\\n    \\},`));
  assert.ok(block, `Missing ${locale} locale`);
  for (const [key, translations] of labels) {
    const match = block[1].match(new RegExp(`'${key}': '([^'\\n]+)'`));
    assert.ok(match?.[1].trim(), `Missing ${locale} ${key} message`);
    translations.add(match[1]);
  }
}
for (const [key, translations] of labels) {
  assert.equal(translations.size, 4, `${key} must be localized, not repeated English`);
}
console.log('PASS: Patient Home appointment readiness source contract (not Flutter/network/widget UAT).');
