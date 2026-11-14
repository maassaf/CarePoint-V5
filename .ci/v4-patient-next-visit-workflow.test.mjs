import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");
const workflow = read(".github/workflows/v4-test.yml").replaceAll("\r\n", "\n");
const stepName = "Test Patient home next-visit ordering";
const exact = [
  "name: " + stepName,
  "        if: ${{ matrix.app == 'patient-mobile' }}",
  "        working-directory: apps/${{ matrix.app }}",
  "        run: flutter test --no-pub --concurrency=1 test/patient_home_appointment_selection_test.dart test/patient_home_next_visit_widget_test.dart",
].join("\n");

function assertPatientHomeGate(yaml) {
  const flutter = yaml.match(/^  flutter-web:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(flutter, "Flutter CI matrix is mandatory");
  assert.match(flutter, /^      max-parallel: 1$/m, "shared VPS needs a bounded Flutter matrix");
  const steps = flutter.split(/^      - /m).slice(1);
  const positions = steps.flatMap((step, index) =>
    step.startsWith("name: " + stepName + "\n") ? [index] : []);
  assert.equal(positions.length, 1, "exactly one patient next-visit widget gate must exist");
  const pos = positions[0];
  assert.equal(steps[pos].trim(), exact, "patient appointment tests must never be bypassed");
  assert.match(steps[pos - 1] ?? "", /^name: Test Patient context switching\n/,
    "patient identity tests must run first");
  assert.match(steps[pos + 1] ?? "", /^name: Build V4 staging web app\n/,
    "patient next-visit widget tests must run before Flutter build");
  assert.match(flutter, /          - patient-mobile\n/, "patient must remain in CI matrix");
  return true;
}

function assertHomeSelector(home, helper) {
  assert.match(home, /import 'patient_home_appointment_selection\.dart';/,
    "real Home dashboard must import the instant-aware selector");
  assert.match(home, /Map<String, dynamic>\? get _nextAppointment\s*=>\s*selectNextUpcomingAppointment\(appointments\);/,
    "Home reminder must use instant-aware selection, never raw ISO string sorting");
  assert.match(helper, /DateTime\.tryParse\(appointment\['startsAt'\]/,
    "parse and normalize timezone offsets into actual instants");
  assert.match(helper, /startsAt\.isBefore\(nextStart\)/,
    "choose chronologically earlier upcoming visit");
  assert.match(helper, /startsAt\.isBefore\(referenceTime\)/,
    "ignore appointments that have already started");
  assert.match(helper, /'CANCELLED', 'COMPLETED', 'NO_SHOW'/,
    "terminal appointments must never appear as the next visit");
}

test("patient Flutter CI runs real home next-visit unit and widget tests before release build",
  () => assert.equal(assertPatientHomeGate(workflow), true));

for (const [label, change] of [
  ["removed gate", (s) => s.replace("      - " + exact + "\n", "")],
  ["ignored failure", (s) => s.replace(exact, exact + "\n        continue-on-error: true")],
  ["disabled gate", (s) => s.replace(exact, exact.replace("if: ${{ matrix.app == 'patient-mobile' }}", "if: false"))],
  ["wrong command", (s) => s.replace(exact, exact.replace("run: flutter test --no-pub", "run: echo bypass && flutter test --no-pub"))],
  ["shell fallback", (s) => s.replace(exact, exact + " || true")],
  ["omitted unit test", (s) => s.replace(exact, exact.replace("test/patient_home_appointment_selection_test.dart ", ""))],
  ["omitted widget test", (s) => s.replace(exact, exact.replace(" test/patient_home_next_visit_widget_test.dart", ""))],
  ["duplicate gate", (s) => s.replace("      - " + exact, "      - " + exact + "\n      - " + exact)],
  ["reordered after build", (s) => s.replace("      - " + exact + "\n      - name: Build V4 staging web app",
    "      - name: Build V4 staging web app\n      - " + exact)],
  ["removed patient matrix", (s) => s.replace("          - patient-mobile\n", "")],
]) {
  test("reject " + label + " in patient home appointment CI", () => {
    assertPatientHomeGate(workflow);
    const mutated = change(workflow);
    assert.notEqual(mutated, workflow, "mutation must actually apply");
    assert.throws(() => assertPatientHomeGate(mutated));
  });
}

const home = read("apps/patient-mobile/lib/patient_home.dart");
const helper = read("apps/patient-mobile/lib/patient_home_appointment_selection.dart");
const actualUnitTest = read("apps/patient-mobile/test/patient_home_appointment_selection_test.dart");
const actualWidgetTest = read("apps/patient-mobile/test/patient_home_next_visit_widget_test.dart");

test("Home reminder uses the time-zone-normalized selector rather than lexical ordering", () => {
  assertHomeSelector(home, helper);
  assert.match(actualUnitTest, /cross-midnight offsets sort by instant/);
  assert.match(actualWidgetTest, /MockClient/);
  assert.match(actualWidgetTest, /find\.text\('Earlier medical visit'\)/);
});

test("reject replacing real instant ordering with a string comparison", () => {
  assert.throws(() => assertHomeSelector(home, helper.replace("startsAt.isBefore(nextStart)", "startsAt.toString().compareTo(nextStart.toString()) < 0")));
});

test("reject disconnecting Home UI from the corrected selector", () => {
  assert.throws(() => assertHomeSelector(
    home.replace("selectNextUpcomingAppointment(appointments)", "appointments.first"),
    helper,
  ));
});
