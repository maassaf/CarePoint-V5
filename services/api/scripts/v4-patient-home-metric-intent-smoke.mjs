import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source contract only, not Dart/Flutter execution, widgets, API writes or UAT.
// Catches a late save overriding explicit chart selection (including A→B→A),
// using fetch ownership as user intent, or suppressing the save confirmation.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_home.dart', import.meta.url), 'utf8');
function section(start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing source section: ${start}`);
  return source.slice(from, to);
}
assert.match(source, /int\s+_metricSelectionGeneration\s*=\s*0\s*;/,
  'Explicit metric intent needs an independent generation');
const chart = section('Widget _vitalsChartCard() {', 'Widget _addMeasurementCard() {');
assert.match(chart, /onChanged: chartLoading\s*\? null\s*: \(value\) async \{\s*if \(value == null\) return;\s*setState\(\(\) \{\s*_metricSelectionGeneration\+\+;\s*selectedMetric = value;\s*measurements = const \[\];\s*\}\);\s*await _loadMeasurements\(value\);/,
  'Only a non-null explicit chart selection advances intent before its fetch');
assert.equal((source.match(/_metricSelectionGeneration\+\+/g) ?? []).length, 1);
assert.equal((source.match(/_metricSelectionGeneration/g) ?? []).length, 4,
  'Intent must only be initialized, incremented, captured and compared');
const record = section('Future<void> _recordMeasurement(', 'Widget _sectionHeader(');
assert.match(record, /if \(accepted != true\) \{\s*valueController.dispose\(\);\s*return;\s*\}\s*final value = double.parse\(valueController.text.trim\(\)\);\s*valueController.dispose\(\);\s*final metricSelectionGeneration = _metricSelectionGeneration;\s*try \{\s*await api.recordPatientObservation\(/,
  'Snapshot accepted-dialog intent before awaiting the observation write');
assert.match(record, /code: metricCode,\s*value: value,\s*unitCode: unitCode,\s*observedAt: DateTime.now\(\),\s*glucoseContext:\s*metricCode.toUpperCase\(\).contains\('GLUCOSE'\) \? glucoseContext : null,/,
  'Preserve the full observation payload including glucose context');
assert.match(record, /\);\s*if \(!mounted\) return;\s*if \(metricSelectionGeneration == _metricSelectionGeneration\) \{\s*setState\(\(\) => selectedMetric = metricCode\);\s*await _loadMeasurements\(metricCode\);\s*\}\s*if \(mounted\) \{\s*ScaffoldMessenger.of\(context\).showSnackBar\(\s*SnackBar\(content: Text\(t\('measurementSaved'\)\)\),\s*\);\s*\}/,
  'Only matching intent may select/query the recorded metric; always confirm mounted success');
assert.equal((record.match(/selectedMetric =/g) ?? []).length, 1);
assert.equal((record.match(/_loadMeasurements\(/g) ?? []).length, 1);
assert.doesNotMatch(record, /_measurementRequestGeneration|_loadGeneration/,
  'Skipping save refresh must not invalidate existing fetch ownership');
assert.match(record, /catch \(value\) \{\s*if \(mounted\) \{\s*ScaffoldMessenger.of\(context\).showSnackBar\(\s*SnackBar\(content: Text\(value.toString\(\)\)\),/,
  'Preserve original mounted error confirmation');

// Illustrative pure JS policy model only; independent of Dart execution.
// Dropdown disables while fetching: A→B→A assumes both choices can complete
// while a write remains pending, not two immediately enabled real UI clicks.
function model(choices, { mounted = true, succeeds = true } = {}) {
  let generation = 0;
  const snapshot = generation;
  let selected = 'A';
  const queries = [];
  for (const choice of choices) { generation++; selected = choice; }
  if (!mounted) return { selected, queries, toast: null };
  if (!succeeds) return { selected, queries, toast: 'error' };
  if (snapshot === generation) { selected = 'A'; queries.push('A'); }
  return { selected, queries, toast: 'saved' };
}
assert.deepEqual(model([]), { selected: 'A', queries: ['A'], toast: 'saved' });
assert.deepEqual(model(['B']), { selected: 'B', queries: [], toast: 'saved' });
assert.deepEqual(model(['B', 'A']), { selected: 'A', queries: [], toast: 'saved' });
assert.deepEqual(model(['B'], { succeeds: false }), { selected: 'B', queries: [], toast: 'error' });
assert.deepEqual(model([], { mounted: false }), { selected: 'A', queries: [], toast: null });
console.log('PASS: Patient Home explicit metric intent source contract and illustrative JS model (not Dart/Flutter/widget/network UAT).');
