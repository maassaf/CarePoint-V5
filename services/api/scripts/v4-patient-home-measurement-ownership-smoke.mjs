import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-contract guard only: does not execute Dart/Flutter, futures or network UAT.
// Catches missing request/parent/metric ownership and stale async state commits.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}
const state = section('class _PatientHomeDashboardState ', 'Future<void> _load()');
const load = section('Future<void> _load() async {', 'Future<void> _loadMeasurements(');
const history = section('Future<void> _loadMeasurements(String code) async {', 'Map<String, dynamic>? get _nextAppointment');
assert.match(state, /int\s+_measurementRequestGeneration\s*=\s*0\s*;/, 'History needs independent monotonic ownership');
assert.match(history, /async\s*\{\s*if \(!mounted \|\| selectedMetric != code\) return;\s*final requestGeneration = \+\+_measurementRequestGeneration;\s*final loadGeneration = _loadGeneration;/, 'Reject unmounted or nonselected entry before claiming request');
assert.equal((history.match(/\+\+_measurementRequestGeneration/g) ?? []).length, 1);
assert.match(history, /bool ownsRequest\(\) =>\s*mounted &&\s*requestGeneration == _measurementRequestGeneration &&\s*loadGeneration == _loadGeneration &&\s*selectedMetric == code;/, 'Ownership must include mount, history identity, dashboard identity and metric');
assert.match(history, /setState\(\(\) \{\s*chartLoading = true;\s*chartError = null;\s*measurements = const \[\];\s*\}\);\s*try/, 'Accepted query clears previous values while starting spinner');
assert.match(history, /final result = await api\.patientObservationHistory\(code, limit: 30\);\s*if \(!ownsRequest\(\)\) return;\s*setState\(\(\) => measurements = _maps\(result\['items'\]\)\);/, 'Stale success must not publish history');
assert.match(history, /catch \(value\) \{\s*if \(ownsRequest\(\)\) setState\(\(\) => chartError = value\.toString\(\)\);\s*\}/, 'Stale failure must not replace current error');
assert.match(history, /finally \{\s*if \(ownsRequest\(\)\) setState\(\(\) => chartLoading = false\);\s*\}/, 'Stale completion must not stop current spinner');
assert.equal((history.match(/setState\(/g) ?? []).length, 4, 'Cover every history state commit');
assert.doesNotMatch(history, /\berror\s*=/, 'History must not change dashboard error');
assert.match(load, /final generation = \+\+_loadGeneration;\s*setState\(\(\) \{\s*loading = true;\s*_appointmentSnapshotReady = false;\s*error = null;\s*chartError = null;\s*chartLoading = false;\s*measurements = const \[\];\s*\}\);\s*try/, 'Dashboard refresh must immediately reset invalidated history busy/data');
assert.match(load, /await _loadMeasurements\(nextMetric\)/, 'Dashboard selected metric still loads history');
assert.match(source, /onPressed:\s*widget\.onOpenVisits/, 'Preserve visits navigation');
assert.match(source, /await api\.recordPatientObservation\(/, 'Preserve record API');
assert.match(source, /await _loadMeasurements\(metricCode\)/, 'Preserve record-success history reload');
console.log('PASS: Patient Home measurement ownership source contract (not Dart/Flutter runtime/widget/network UAT).');
