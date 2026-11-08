import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source-only: a failed initial/refresh dashboard batch must not claim empty
// catalog/history. This does not execute Dart, Flutter, widgets, or network UAT.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}
const chart = section('Widget _vitalsChartCard() {', 'Widget _addMeasurementCard() {');
// Direct chart children: pending spinner, failed unpublished snapshot
// suppression, genuine catalog-empty, then published history controls.
assert.match(chart, /children: \[\s*_sectionHeader\(Icons.monitor_heart_outlined, t\('vitalsGraph'\)\),\s*const SizedBox\(height: 12\),\s*if \(loading && !_appointmentSnapshotReady\)\s*const SizedBox\(\s*height: 170,\s*child: Center\(child: CircularProgressIndicator\(\)\),\s*\)\s*else if \(error != null && !_appointmentSnapshotReady\)\s*const SizedBox.shrink\(\)\s*else if \(catalog.isEmpty\)\s*Text\(t\('noVitalTypes'\)\)\s*else \.\.\.\[\s*DropdownButtonFormField<String>\(/,
  'Failed unpublished dashboard snapshot must suppress chart body before either empty-state path');
assert.equal((chart.match(/else if \(error != null && !_appointmentSnapshotReady\)/g) ?? []).length, 1);
const build = section('Widget build(BuildContext context)', 'Widget _visitReminderCard()');
assert.match(build, /if \(error != null\) \.\.\.\[[\s\S]*?Expanded\(child: Text\(error!\)\),\s*IconButton\(\s*onPressed: _load,/,
  'Global dashboard error and batch retry remain visible');
assert.match(chart, /else if \(chartError != null\)[\s\S]*?Text\(chartError!\)[\s\S]*?_loadMeasurements\(code\);[\s\S]*?else if \(values.isEmpty\)[\s\S]*?Text\(t\('noMeasurements'\)\)[\s\S]*?_PatientVitalsPainter\(values\)/,
  'Published history error/retry, genuine empty and populated chart remain distinct');
const load = section('Future<void> _load() async {', 'Future<void> _loadMeasurements(');
assert.match(load, /loading = true;\s*_appointmentSnapshotReady = false;/);
assert.match(load, /catalog = nextCatalog;\s*selectedMetric = nextMetric;\s*_appointmentSnapshotReady = true;/);
assert.match(load, /catch \(value\)[\s\S]*?setState\(\(\) => error = value.toString\(\)\);[\s\S]*?finally[\s\S]*?setState\(\(\) => loading = false\);/);
assert.doesNotMatch(load.slice(load.indexOf('} catch (value)')), /_appointmentSnapshotReady\s*=/,
  'A failed initial or refresh batch cannot publish readiness');
console.log('PASS: Patient Home failed-snapshot chart source contract (not Dart/Flutter/runtime/widget/network UAT).');
