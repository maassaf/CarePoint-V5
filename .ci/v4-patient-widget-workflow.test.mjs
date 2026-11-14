import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
const stepName = "Test Patient context switching";
const exact = [
  "name: " + stepName,
  "        if: ${{ matrix.app == 'patient-mobile' }}",
  "        working-directory: apps/${{ matrix.app }}",
  "        run: flutter test --no-pub --concurrency=1 test/patient_context_switch_test.dart",
].join("\n");

function verifyFlutterWidgetGate(yaml) {
  const flutter = yaml.match(/^  flutter-web:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(flutter, "Flutter matrix job must exist");
  for (const app of ["patient-mobile", "doctor-mobile", "provider-mobile", "transport-provider-mobile"]) {
    assert.ok(flutter.includes("          - " + app + "\n"), "Flutter matrix cannot drop " + app);
  }
  assert.doesNotMatch(flutter, /^    (?:if|continue-on-error):/m);
  const steps = flutter.split(/^      - /m).slice(1);
  const positions = steps.flatMap((step,i)=>step.startsWith("name: " + stepName + "\n") ? [i] : []);
  assert.equal(positions.length, 1, "mandatory widget tests must appear exactly once");
  const pos = positions[0];
  assert.equal(steps[pos].trim(), exact, "widget test step cannot be conditioned away or bypassed");
  assert.match(steps[pos-1]??"", /^name: Analyze app\n/, "widget test requires a previous analyze");
  assert.match(steps[pos+1]??"", /^name: Test Patient home next-visit ordering\n/, "context widget test must precede the appointment widget test");
  assert.match(steps[pos+2]??"", /^name: Build V4 staging web app\n/, "both patient widget gates must precede build");
}

test("patient context widget tests run in pinned Flutter CI before staging builds",()=>{
  verifyFlutterWidgetGate(workflow);
});
for (const [name,mutate] of [
  ["missing step", (s)=>s.replace("      - " + exact + "\n", "")],
  ["ignored failure", (s)=>s.replace(exact,exact+"\n        continue-on-error: true")],
  ["incorrect patient filter", (s)=>s.replace("if: ${{ matrix.app == 'patient-mobile' }}", "if: false")],
  ["wrong test command", (s)=>s.replace("run: flutter test --no-pub --concurrency=1 test/patient_context_switch_test.dart", "run: echo bypass")],
  ["shell fallback", (s)=>s.replace("test/patient_context_switch_test.dart", "test/patient_context_switch_test.dart || true")],
  ["duplicated step", (s)=>s.replace("      - "+exact, "      - "+exact+"\n      - "+exact)],
  ["skip patient matrix", (s)=>s.replace("          - patient-mobile\n", "")],
  ["wrong ordering", (s)=>s.replace("      - "+exact+"\n      - name: Test Patient home next-visit ordering", "      - name: Test Patient home next-visit ordering")],
]) {
  test("reject " + name + " widget CI bypass",()=>{
    verifyFlutterWidgetGate(workflow);
    const modified=mutate(workflow);
    assert.notEqual(modified,workflow);
    assert.throws(()=>verifyFlutterWidgetGate(modified));
  });
}
