import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-contract guard only. Does not execute Dart/Flutter or model futures.
// Catches missing ownership at entry, success, error, and final loading commits.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}
const state = section('class _PatientHomeDashboardState ', 'Future<void> _loadMeasurements(');
const load = section('Future<void> _load() async {', 'Future<void> _loadMeasurements(');
assert.match(state, /int\s+_loadGeneration\s*=\s*0\s*;/, 'Dashboard must declare monotonic load ownership');
assert.match(load, /async\s*\{\s*if\s*\(!mounted\)\s*return;\s*final generation = \+\+_loadGeneration;\s*setState\(\(\)\s*\{\s*loading = true;\s*_appointmentSnapshotReady = false;\s*error = null;/, 'Mounted entry must claim ownership before resetting state');
assert.equal((load.match(/\+\+_loadGeneration/g) ?? []).length, 1);
assert.equal((load.match(/setState\(/g) ?? []).length, 4, 'Every load commit site must be covered');
assert.match(load, /await Future\.wait<dynamic>\(\[\s*api\.myAppointments\(\),\s*api\.patientMedicationReminders\(\),\s*api\.patientObservationCatalog\(\),\s*\]\)/);
assert.match(load, /if\s*\(!mounted\s*\|\|\s*generation != _loadGeneration\)\s*return;\s*setState\(\(\)\s*\{\s*appointments = nextAppointments;\s*reminders = nextReminders;\s*catalog = nextCatalog;\s*selectedMetric = nextMetric;\s*_appointmentSnapshotReady = true;\s*\}\);/, 'Stale success must not commit any snapshot field');
const guard = load.indexOf('if (!mounted || generation != _loadGeneration) return;');
for (const preparation of ['final nextAppointments =', 'final nextReminders =', 'final nextCatalog =', 'final nextMetric =']) {
  assert.ok(load.indexOf(preparation) > load.indexOf('await Future.wait'));
  assert.ok(load.indexOf(preparation) < guard, 'Prepare results before ownership check');
}
assert.match(load, /catch \(value\)\s*\{\s*if \(mounted && generation == _loadGeneration\)\s*\{\s*setState\(\(\) => error = value\.toString\(\)\);\s*\}\s*\}/, 'Stale errors must not overwrite current error');
assert.match(load, /finally\s*\{\s*if \(mounted && generation == _loadGeneration\)\s*\{\s*setState\(\(\) => loading = false\);\s*\}\s*\}/, 'Stale completion must not clear current loading');
assert.doesNotMatch(load.slice(load.indexOf('} catch (value)')), /_appointmentSnapshotReady/);
const card = section('Widget _visitReminderCard() {', 'Widget _medicationReminderCard() {');
assert.match(card, /if \(!_appointmentSnapshotReady\)\s*Text\(t\(loading \? 'visitLoading' : 'visitUnavailable'\)\)\s*else if \(visit == null\)/);
assert.equal((card.match(/onPressed:\s*widget\.onOpenVisits/g) ?? []).length, 1);
assert.match(card, /\],\s*const SizedBox\(height: 10\),\s*OutlinedButton\.icon\(\s*onPressed: widget\.onOpenVisits,/, 'Open Visits stays outside conditional content');
console.log('PASS: Patient Home load ownership source contract (not Dart/Flutter runtime/widget/network UAT).');
