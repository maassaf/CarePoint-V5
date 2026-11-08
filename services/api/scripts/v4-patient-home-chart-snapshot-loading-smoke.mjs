import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-only regression: catches a missing/misnested pending-snapshot gate,
// or a loading-only gate that masks published history. Not Dart/Flutter/UAT.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}
const chart = section('Widget _vitalsChartCard() {', 'Widget _addMeasurementCard() {');
// Anchor at the chart's own direct Column children, not a global condition.
assert.match(chart, /return Card\(\s*key: const ValueKey\('patient-home-vitals-chart'\),\s*child: Padding\(\s*padding: const EdgeInsets.all\(16\),\s*child: Column\(\s*crossAxisAlignment: CrossAxisAlignment.stretch,\s*children: \[\s*_sectionHeader\(Icons.monitor_heart_outlined, t\('vitalsGraph'\)\),\s*const SizedBox\(height: 12\),\s*if \(loading && !_appointmentSnapshotReady\)\s*const SizedBox\(\s*height: 170,\s*child: Center\(child: CircularProgressIndicator\(\)\),\s*\)\s*else if \(error != null && !_appointmentSnapshotReady\)\s*const SizedBox.shrink\(\)\s*else if \(catalog.isEmpty\)\s*Text\(t\('noVitalTypes'\)\)\s*else \.\.\.\[\s*DropdownButtonFormField<String>\(/,
  'Chart direct children require pending snapshot spinner before catalog empty; use loading && !_appointmentSnapshotReady');
assert.equal((chart.match(/if \(loading && !_appointmentSnapshotReady\)/g) ?? []).length, 1);
assert.match(chart, /if \(chartLoading\)\s*const SizedBox\(\s*height: 170,\s*child: Center\(child: CircularProgressIndicator\(\)\),\s*\)\s*else if \(chartError != null\)/);
const failure = chart.indexOf('else if (chartError != null)');
const empty = chart.indexOf('else if (values.isEmpty)');
assert.ok(empty > failure, 'History error precedes genuine empty history');
assert.match(chart.slice(failure, empty), /Text\(chartError!\)/);
assert.match(chart.slice(failure, empty), /final code = selectedMetric;\s*if \(code != null\) _loadMeasurements\(code\);/);
assert.match(chart.slice(empty), /child: Center\(child: Text\(t\('noMeasurements'\)\)\),[\s\S]*?else \.\.\.\[[\s\S]*?painter: _PatientVitalsPainter\(values\)/);
assert.match(chart, /_metricSelectionGeneration\+\+;\s*selectedMetric = value;\s*measurements = const \[\];[\s\S]*?await _loadMeasurements\(value\);/);
const load = section('Future<void> _load() async {', 'Future<void> _loadMeasurements(');
assert.match(load, /final generation = \+\+_loadGeneration;\s*setState\(\(\) \{\s*loading = true;\s*_appointmentSnapshotReady = false;/);
assert.match(load, /if \(!mounted \|\| generation != _loadGeneration\) return;\s*setState\(\(\) \{\s*appointments = nextAppointments;\s*reminders = nextReminders;\s*catalog = nextCatalog;\s*selectedMetric = nextMetric;\s*_appointmentSnapshotReady = true;\s*\}\);[\s\S]*?await _loadMeasurements\(nextMetric\);/);
assert.match(load, /finally \{\s*if \(mounted && generation == _loadGeneration\) \{\s*setState\(\(\) => loading = false\);/);
assert.doesNotMatch(load.slice(load.indexOf('} catch (value)')), /_appointmentSnapshotReady/);
const history = section('Future<void> _loadMeasurements(String code)', 'Map<String, dynamic>? get _nextAppointment');
assert.match(history, /final requestGeneration = \+\+_measurementRequestGeneration;\s*final loadGeneration = _loadGeneration;/);
assert.match(history, /bool ownsRequest\(\) =>\s*mounted &&\s*requestGeneration == _measurementRequestGeneration &&\s*loadGeneration == _loadGeneration &&\s*selectedMetric == code;/);
assert.doesNotMatch(history, /_appointmentSnapshotReady/);
assert.match(source, /Widget build\(BuildContext context\) => RefreshIndicator\(\s*onRefresh: _load,\s*child: ListView\(/);
const visits = section('Widget _visitReminderCard()', 'Widget _medicationReminderCard()');
assert.match(visits, /\],\s*const SizedBox\(height: 10\),\s*OutlinedButton.icon\(\s*onPressed: widget.onOpenVisits,/);
assert.match(source, /SnackBar\(content: Text\(t\('measurementSaved'\)\)\)/);
console.log('PASS: Patient Home chart snapshot loading source contract (not Dart/Flutter/runtime/widget/network UAT).');
