import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Source contracts only: Dart/Flutter runtime and rendered UAT are NOT_RUN.
// Catches losing query forwarding, empty-state search, serialization, or endpoint isolation.
const source = readFileSync(new URL('../../../apps/patient-mobile/lib/patient_transport.dart', import.meta.url), 'utf8');
const api = readFileSync(new URL('../../../packages/mobile_core/lib/transport_api.dart', import.meta.url), 'utf8');
assert.match(api, /transportHealthcareCenters\(\{String\? query\}\)/);
assert.match(api, /Uri.encodeQueryComponent\(query!\.trim\(\)\)/);
const section = (start, end) => {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `Missing ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `Missing boundary ${end}`);
  return source.slice(from, to);
};
const select = section('  Future<void> _selectHealthcareCenter(', '  Future<void> _saveCurrentLocation(');
assert.match(select, /_TransportHealthcareSearchDialog/, 'initial empty catalog must still open searchable dialog');
assert.doesNotMatch(select, /items\.isEmpty|transportHealthcareCenters\(/, 'do not prefetch and abort empty catalog');
assert.match(select, /if \(location != null && mounted\) _applyFormLocation\(location, pickup: pickup\)/);
const picker = section('String _healthcareSearchLabel(', 'class _TransportLocationSearchDialog ');
assert.match(picker, /transportHealthcareCenters\(query: query\.text\.trim\(\)\)/);
assert.equal((picker.match(/transportHealthcareCenters\(/g) ?? []).length, 1, 'one network request site');
assert.match(picker, /if \(busy\) return;/, 'serialize button and keyboard submissions');
assert.match(picker, /enabled: !busy/);
assert.match(picker, /onPressed: busy \? null : _search/);
assert.match(picker, /onSubmitted: .*_search\(\)/);
assert.match(picker, /labelText: _healthcareSearchLabel\(widget.locale\)/);
for (const locale of ['en', 'es', 'fr', 'ar']) assert.match(picker, new RegExp(`CarePointLocale\\.${locale} =>`));
assert.match(picker, /initState\(\)[\s\S]*?_search\(\)/);
assert.match(picker, /if \(!mounted\) return;/);
assert.match(picker, /catch \(_\)[\s\S]*?common.error/);
assert.match(picker, /finally[\s\S]*?if \(mounted\) setState\(\(\) => busy = false\)/);
assert.match(picker, /Semantics\(liveRegion: true,[\s\S]*?common.loading/);
assert.match(picker, /noHealthcareCenters/);
assert.match(picker, /noLocationMatches/);
assert.match(picker, /common.retry/);
assert.match(picker, /query.dispose\(\)/);
assert.match(picker, /candidate.isValid \? \(\) => Navigator.pop\(context, candidate\) : null/);
assert.doesNotMatch(picker, /candidate.hasCoordinates\s*\?|pickupAddress|destinationAddress|reverseGeocode|previewTransportRoute/);
const apply = section('  void _applyFormLocation(', '  Future<void> _selectSavedLocation(');
for (const part of ['Address', 'Latitude', 'Longitude']) assert.match(apply, new RegExp(`pickup \\? pickup${part} : destination${part}`));
assert.match(source, /_selectHealthcareCenter\(pickup: true\)/);
assert.match(source, /_selectHealthcareCenter\(pickup: false\)/);
assert.match(source, /routePreviewAvailable && mode == 'GROUND'/);
assert.match(source, /DropdownMenuItem\(value: 'AIR'/);
assert.match(source, /return location.isValid \? location : null/);
console.log('PASS healthcare picker source contracts (Flutter/runtime UAT NOT_RUN)');
