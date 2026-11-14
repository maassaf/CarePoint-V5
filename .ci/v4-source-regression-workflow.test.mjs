import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sourceRegressionTests, validateTestInventory } from "./v4-source-regression-suite.mjs";

const workflow = readFileSync(new URL("../.github/workflows/v4-test.yml", import.meta.url),"utf8").replaceAll("\r\n","\n");
const stepName = "Verify isolated V4 source regressions";
const run = "node .ci/v4-source-regression-suite.mjs";
function validateWorkflow(text) {
  const job = text.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(job,"node-build job is mandatory");
  assert.doesNotMatch(job,/^    (?:if|continue-on-error):/m);
  const steps = job.split(/^      - /m).slice(1);
  const positions=steps.flatMap((step,i)=>step.startsWith("name: "+stepName+"\n")?[i]:[]);
  assert.equal(positions.length,1,"exactly one source regression gate");
  const i=positions[0];
  assert.match(steps[i-1]??"",/^run: npm ci\s*$/,"run after dependency installation");
  assert.equal(steps[i].trim(),"name: "+stepName+"\n        run: "+run);
  assert.match(steps[i+1]??"",/^name: Build shared packages before application workspaces\n/,
    "source contract must precede dependency-ordered compilation");
  assert.match(steps[i+2]??"",/^run: npm run build\s*$/,"the full workspace build must remain mandatory");
}
test("node-build invokes the complete source regression gate after npm ci before build",()=>{
  validateWorkflow(workflow);
  assert.deepEqual(validateTestInventory(), {count:41,sourceOnly:true,clinicalUatExecuted:false});
});
for (const [name, change] of [
 ["missing",(w)=>w.replace("      - name: "+stepName+"\n        run: "+run+"\n","")],
 ["conditional",(w)=>w.replace("run: "+run,"run: "+run+"\n        if: false")],
 ["ignored",(w)=>w.replace("run: "+run,"run: "+run+"\n        continue-on-error: true")],
 ["wrong command",(w)=>w.replace("run: "+run,"run: echo bypass")],
 ["shell bypass",(w)=>w.replace("run: "+run,"run: "+run+" || true")],
 ["duplicate",(w)=>w.replace("      - name: "+stepName,"      - name: "+stepName+"\n        run: "+run+"\n      - name: "+stepName)],
 ["misordered",(w)=>w.replace("      - run: npm ci\n      - name: "+stepName+"\n        run: "+run,"      - name: "+stepName+"\n        run: "+run+"\n      - run: npm ci")],
 ["optional job",(w)=>w.replace("  node-build:\n","  node-build:\n    if: false\n")],
]) {
 test("reject "+name+" source gate variant",()=>{
   validateWorkflow(workflow);
   const changed=change(workflow);
   assert.notEqual(changed,workflow);
   assert.throws(()=>validateWorkflow(changed));
 });
}
test("source gate manifest rejects omissions and repetitions without substituting other tests",()=>{
  validateTestInventory();
  assert.throws(()=>validateTestInventory(sourceRegressionTests.slice(0,-1)));
  const duplicate=[...sourceRegressionTests];
  duplicate[3]=duplicate[4];
  assert.throws(()=>validateTestInventory(duplicate));
  const renamed=[...sourceRegressionTests];
  renamed[2]=".ci/unrelated-test.mjs";
  assert.throws(()=>validateTestInventory(renamed));
});


// Prevent Forgejo V4 workflows from falling back to shared instance runners.
const isolatedRunnerDeclaration = "    runs-on: ${{ github.server_url == 'https://github.com' && 'ubuntu-24.04' || 'v4-ci-isolated' }}";
function assertV4RunnerIsolation(yaml) {
  for (const name of ["node-build", "flutter-web", "staging-contract", "rich-data-runtime"]) {
    const section = yaml.split("  " + name + ":\n")[1]?.split(/^  [a-z][a-z-]*:/m)[0];
    assert.ok(section, name + " job must remain mandatory");
    assert.ok(section.split("\n").includes(isolatedRunnerDeclaration), name + " must route to v4-ci-isolated");
  }
}
test("all V4 jobs use scoped runner on Forgejo and retain GitHub fallback", () => assertV4RunnerIsolation(workflow));
for (const [name, substitute] of [
  ["shared runner", "    runs-on: ubuntu-24.04"],
  ["builder label", "    runs-on: docker-builder"],
  ["unconditional label", "    runs-on: v4-ci-isolated"],
]) {
  test("reject " + name + " for V4 CI", () => {
    const altered = workflow.replace(isolatedRunnerDeclaration, substitute);
    assert.notEqual(altered, workflow);
    assert.throws(() => assertV4RunnerIsolation(altered));
  });
}
