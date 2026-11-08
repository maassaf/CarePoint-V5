import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-only structural contract; does not execute Dart/Flutter futures or UI.
// Catches chart failures leaking into dashboard state and misleading empty UI.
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
const banner = section('if (error != null)', 'Widget _visitReminderCard()');
const chart = section('Widget _vitalsChartCard()', 'Widget _addMeasurementCard()');
assert.match(state, /String\? chartError;/, 'History requires a separate chartError field');
assert.match(state, /String\? error;/, 'Dashboard retains its independent error');
assert.match(load, /if \(!mounted\) return;[\s\S]*?setState\(\(\) \{[\s\S]*?error = null;\s*chartError = null;/, 'Mounted dashboard entry clears both errors');
assert.match(history, /if \(!mounted \|\| selectedMetric != code\) return;\s*final requestGeneration = \+\+_measurementRequestGeneration;\s*final loadGeneration = _loadGeneration;/);
assert.match(history, /bool ownsRequest\(\) =>\s*mounted &&\s*requestGeneration == _measurementRequestGeneration &&\s*loadGeneration == _loadGeneration &&\s*selectedMetric == code;/, 'All four ownership factors protect chart state');
assert.match(history, /setState\(\(\) \{\s*chartLoading = true;\s*chartError = null;\s*measurements = const \[\];\s*\}\);\s*try/, 'Accepted history start clears chart failure only');
assert.match(history, /catch \(value\) \{\s*if \(ownsRequest\(\)\) setState\(\(\) => chartError = value.toString\(\)\);\s*\}/, 'Only owned failure publishes chartError');
assert.doesNotMatch(history, /\berror\s*=/, 'History never assigns dashboard error');
assert.match(history, /if \(!ownsRequest\(\)\) return;\s*setState\(\(\) => measurements = _maps\(result\['items'\]\)\);/);
assert.match(history, /finally \{\s*if \(ownsRequest\(\)\) setState\(\(\) => chartLoading = false\);/);
assert.equal((history.match(/setState\(/g) ?? []).length, 4);
const loading = chart.indexOf('if (chartLoading)');
const failure = chart.indexOf('else if (chartError != null)');
const empty = chart.indexOf('else if (values.isEmpty)');
assert.ok(loading >= 0 && failure > loading && empty > failure, 'Loading, chart error and genuine empty success are exclusive ordered branches');
const failureUI = chart.slice(failure, empty);
assert.match(failureUI, /Text\(chartError!\)/);
assert.match(failureUI, /onPressed: selectedMetric == null\s*\? null\s*: \(\) \{\s*final code = selectedMetric;\s*if \(code != null\) _loadMeasurements\(code\);\s*\}/, 'Retry rechecks current metric at tap time without asserting mutable state non-null');
assert.doesNotMatch(failureUI, /selectedMetric!/, 'Refresh may invalidate metric before a previously built retry is tapped');
assert.match(failureUI, /Icon\(Icons.refresh_outlined\)/);
assert.match(failureUI, /tooltip: MaterialLocalizations\.of\(context\)\.refreshIndicatorSemanticLabel,/, 'Chart retry has a localized semantic tooltip');
assert.doesNotMatch(failureUI, /\b_load\(|noMeasurements/);
assert.match(banner, /Text\(error!\)/);
assert.match(banner, /onPressed: _load,/);
assert.doesNotMatch(banner, /chartError/);
assert.match(chart, /_metricSelectionGeneration\+\+;\s*selectedMetric = value;\s*measurements = const \[\];[\s\S]*?await _loadMeasurements\(value\);/);
assert.doesNotMatch(chart, /\berror\s*=/);
assert.match(source, /final metricSelectionGeneration = _metricSelectionGeneration;[\s\S]*?if \(metricSelectionGeneration == _metricSelectionGeneration\) \{\s*setState\(\(\) => selectedMetric = metricCode\);\s*await _loadMeasurements\(metricCode\);/);
assert.match(source, /SnackBar\(content: Text\(t\('measurementSaved'\)\)\)/);
console.log('PASS: Patient Home chart error isolation source contract (not Dart/Flutter runtime/widget/network UAT).');
