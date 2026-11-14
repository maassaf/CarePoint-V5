import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const workflow=readFileSync(new URL("../.github/workflows/v4-test.yml",import.meta.url),"utf8").replaceAll("\r\n","\n");
const stepName="Verify compiled API domain engines";
const expected=[
 "name: "+stepName,
 "        run: |",
 "          node services/api/scripts/v2-dependents-smoke.mjs",
 "          node services/api/scripts/v2-questionnaire-engine-smoke.mjs",
 "          node services/api/scripts/v2-provider-capabilities-smoke.mjs",
 "          node services/api/scripts/v2-clinical-profile-smoke.mjs",
 "          node services/api/scripts/v2-clinical-audit-metadata-smoke.mjs",
 "          node services/api/scripts/v2-health-profile-smoke.mjs",
].join("\n");
function validate(yaml) {
  const nodeJob=yaml.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(nodeJob,"mandatory node-build job");
  assert.doesNotMatch(nodeJob,/^    (?:if|continue-on-error):/m);
  const steps=nodeJob.split(/^      - /m).slice(1);
  const pos=steps.flatMap((item,i)=>item.startsWith("name: "+stepName+"\n")?[i]:[]);
  assert.equal(pos.length,1);
  assert.equal(steps[pos[0]].trim(),expected,"compiled domain gate must retain every check");
  assert.equal(steps[pos[0]-2]?.trim(),"run: npm run build","compiled API domain checks require the full root build");
  assert.equal(steps[pos[0]-1]?.trim(),[
    "name: Verify complete API contract regression suite",
    "        env:",
    "          NODE_ENV: test",
    "        run: npm --workspace @carepoint/api test",
  ].join("\n"),"compiled domain checks must immediately follow the full API regression suite");
  assert.equal(pos[0],steps.length-1,"compiled domain gate must be final and mandatory");
}
test("six compiled clinical and transport engine smokes run after Node build",()=>validate(workflow));
for(const [name,edit] of [
 ["missing gate",(s)=>s.replace("      - "+expected+"\n","")],
 ["disabled gate",(s)=>s.replace(expected,expected+"\n        if: false")],
 ["ignored gate",(s)=>s.replace(expected,expected+"\n        continue-on-error: true")],
 ["missing dependents",(s)=>s.replace("          node services/api/scripts/v2-dependents-smoke.mjs\n","")],
 ["missing questionnaire",(s)=>s.replace("          node services/api/scripts/v2-questionnaire-engine-smoke.mjs\n","")],
 ["missing provider",(s)=>s.replace("          node services/api/scripts/v2-provider-capabilities-smoke.mjs\n","")],
 ["missing clinical profile",(s)=>s.replace("          node services/api/scripts/v2-clinical-profile-smoke.mjs\n","")],
 ["missing audit",(s)=>s.replace("          node services/api/scripts/v2-clinical-audit-metadata-smoke.mjs\n","")],
 ["missing health",(s)=>s.replace("          node services/api/scripts/v2-health-profile-smoke.mjs","")],
 ["swallowed failure",(s)=>s.replace("node services/api/scripts/v2-health-profile-smoke.mjs","node services/api/scripts/v2-health-profile-smoke.mjs || true")],
 ["wrong order",(s)=>{
   const fullBuild="      - run: npm run build\n";
   const compiled="      - "+expected+"\n";
   return s.replace(fullBuild,"").replace(compiled,compiled+fullBuild);
 }],
 ["duplicated gate",(s)=>s.replace("      - "+expected,"      - "+expected+"\n      - "+expected)],
]) {
 test("reject "+name+" for compiled API domain gate",()=>{
   validate(workflow);
   const mutated=edit(workflow);
   assert.notEqual(mutated,workflow);
   assert.throws(()=>validate(mutated));
 });
}
