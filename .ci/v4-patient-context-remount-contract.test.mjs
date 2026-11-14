// Bounded source-only regression checks for SEC-06.
// These inspect actual Dart/Flutter code, not runtime, widget effects or HTTP responses.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const main = read("apps/patient-mobile/lib/main.dart");
const dependents = read("packages/mobile_core/lib/patient_dependents.dart");
const widgets = read("apps/patient-mobile/test/patient_context_switch_test.dart");
const pubspec = read("apps/patient-mobile/pubspec.yaml");
const lock = read("apps/patient-mobile/pubspec.lock");
function between(source, start, end) {
  const a=source.indexOf(start), b=source.indexOf(end,a+start.length);
  assert.ok(a>=0 && b>a, "missing source boundaries: "+start+" / "+end);
  return source.slice(a,b);
}
const shell = between(main, "class _PatientShellState", "\n}\n");
const get = between(shell, "  Future<bool> _loadPatientContext(", "  Future<void> _finishPatientContextSwitch(");
const refresh = between(shell, "  Future<void> _finishPatientContextSwitch(", "  Future<void> _retryPatientContextRefresh(");
const openDependents = between(shell, "  Future<void> openDependents(", "  Future<void> openEmergencyContacts(");
const recovery = between(shell, "  Future<void> _resetPatientContextToSelf(", "  Future<void> openAvailability(");
const tree = shell.slice(shell.indexOf("  Widget build(BuildContext context) => Scaffold("));
test("patient shell gates all five tabs until patient identity confirmed", () => {
  assert.match(tree, /body: refreshingPatientContext\s*\?/);
  assert.match(tree, /patientContextUnavailable\s*\?/);
  assert.match(tree, /IndexedStack\(key: ValueKey\('patient-context-\$contextVersion'\)/);
  assert.equal((tree.match(/_withPatientContext\(/g)??[]).length, 5);
});
test("new session invalidates previous account context and clinical state", () => {
  assert.match(shell, /if \(!identical\(oldWidget\.session, widget\.session\)\)/);
  assert.match(shell, /contextRequestEpoch\+\+;/);
  assert.match(shell, /contextRefreshEpoch\+\+;/);
  assert.match(shell, /contextVersion\+\+;/);
  assert.match(shell, /activePatientContext = const \{\};/);
});
test("stale patient-context response cannot win over current request", () => {
  assert.match(get, /final requestEpoch = \+\+contextRequestEpoch;/);
  assert.match(get, /if \(!mounted \|\| requestEpoch != contextRequestEpoch\) return false;/);
  assert.match(refresh, /final refreshEpoch = \+\+contextRefreshEpoch;/);
  assert.match(refresh, /if \(!mounted \|\| refreshEpoch != contextRefreshEpoch\) return;/);
});
test("selected patient ID and mode must match server's confirmed response", () => {
  assert.match(get, /patientId\.isNotEmpty/);
  assert.match(get, /requiredPatientId == null \|\| patientId == requiredPatientId/);
  assert.match(get, /requiredMode == null \|\| mode == requiredMode/);
  assert.match(get, /activePatientContext = confirmed \? value : const \{\}/);
});
test("family switch discards old tabs before asynchronous server refresh", () => {
  assert.match(openDependents, /Navigator\.push<Map<String, dynamic>>/);
  assert.match(openDependents, /contextVersion\+\+;/);
  assert.match(openDependents, /activePatientContext = const \{\};/);
  assert.match(openDependents, /expectedPatientId = selected\?\['patientId'\]/);
  assert.match(openDependents, /expectedPatientMode = selected\?\['mode'\]/);
  assert.match(openDependents, /await _finishPatientContextSwitch\(\)/);
});
test("dependent-page switch accepts only server-confirmed dependent identity", () => {
  const dep = between(dependents,"  Future<void> _switchDependent(", "  Future<void> _");
  assert.match(dep, /final requestedId = relation\['dependentPatientId'\]/);
  assert.match(dep, /selected\['mode'\] != 'DEPENDENT'/);
  assert.match(dep, /selected\['patientId'\]\?\.toString\(\) != requestedId/);
  assert.match(dep, /Navigator\.pop<Map<String, dynamic>>/);
});
test("explicit SELF recovery requires POST result and refreshed identity", () => {
  assert.match(recovery, /switchPatientContext\(mode: 'SELF'\)/);
  assert.match(recovery, /selected\['mode'\] != 'SELF'/);
  assert.match(recovery, /expectedPatientMode = 'SELF'/);
  assert.match(recovery, /await _finishPatientContextSwitch\(\)/);
});
test("new flow preserves Profile questionnaire and active home/visits affordances", () => {
  assert.match(main, /ValueKey\('patient-profile-questionnaire-entry'\)/);
  assert.match(main, /onPressed: openRequestedQuestionnaires/);
  assert.match(main, /PatientHomeDashboard\(/);
  assert.match(main, /CareVisitsPage\(/);
  assert.match(main, /PatientQuestionnaireStatusCard\(/);
});
test("four language patient-context failure/recovery labels are present", () => {
  for (const lang of ["en","ar","fr","es"]) {
    const body = dependents.split("CarePointLocale."+lang+": {")[1]?.split("\n    },")[0];
    assert.ok(body, "missing "+lang);
    for (const term of ["contextUnavailable","switchToSelf","refresh"]) assert.ok(body.includes("'"+term+"'"), lang+" missing "+term);
  }
});
test("eight actual Flutter widget scenarios are staged but not counted as UAT", () => {
  assert.equal((widgets.match(/testWidgets\(/g)??[]).length, 8);
  assert.match(widgets, /old clinical tab is hidden during dependent context refresh/);
  assert.match(widgets, /wrong-patient GET after dependent selection fails closed/);
  assert.match(widgets, /replacing signed-in session clears prior clinical tabs/);
  assert.match(widgets, /revoked dependent can explicitly return to SELF/);
  assert.match(widgets, /B1 token rotation clears dependent clinical tabs until explicit context selection/);
  assert.match(widgets, /C1 Account questionnaire stays disabled for selected dependent/);
  assert.match(main, /void _onSessionRotated\(\)/);
  assert.match(main, /patientContextUnavailable = hadDependent/);
});
test("Flutter widget dependencies are reproducibly locked by native Flutter 3.47.2", () => {
  assert.match(pubspec,/dev_dependencies:/);
  assert.match(pubspec,/flutter_test:\s*\n\s*sdk: flutter/);
  assert.match(pubspec,/http: \^1\.2\.2/);
  assert.match(lock,/^  flutter_test:\n    dependency: "direct dev"/m);
  assert.match(lock,/^  http:\n    dependency: "direct dev"/m);
  // Enforce the byte-exact lockfile generated by Flutter, not a claimed update.
  const sha = createHash("sha256").update(lock, "utf8").digest("hex");
  assert.match(read(".ci/flutter-pubspec-locks.sha256"),
    new RegExp("^" + sha + "  apps/patient-mobile/pubspec\\.lock$", "m"));
});
