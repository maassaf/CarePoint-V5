import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const workflow=readFileSync(new URL("../.github/workflows/v4-test.yml",import.meta.url),"utf8").replaceAll("\r\n","\n");
const bootstrapName="Build shared packages before application workspaces";
const bootstrap=[
  "name: "+bootstrapName,
  "        run: |",
  "          npm run build --workspace @carepoint/contracts",
  "          npm run build --workspace @carepoint/identity",
  "          npm run build --workspace @carepoint/security",
].join("\n");

function verify(yaml) {
  const nodeBuild=yaml.match(/^  node-build:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(nodeBuild,"node-build job required");
  assert.doesNotMatch(nodeBuild,/^    (?:if|continue-on-error):/m);
  const steps=nodeBuild.split(/^      - /m).slice(1);
  const positions=steps.flatMap((s,i)=>s.startsWith("name: "+bootstrapName+"\n")?[i]:[]);
  assert.equal(positions.length,1,"shared dependency build must occur exactly once");
  const position=positions[0];
  assert.equal(steps[position].trim(),bootstrap,"shared dependency order must be literal and mandatory");
  assert.match(steps[position-1]??"",/^name: Verify isolated V4 source regressions\n/);
  assert.equal(steps[position+1]?.trim(),"run: npm run build","full root workspaces cannot be skipped");
  assert.ok(steps.slice(0,position).some(s=>s.trim()==="run: npm ci"),"must install before building");
}
test("Node CI builds contracts identity security before all app workspaces",()=>verify(workflow));
for(const [name,edit] of [
 ["missing prebuild",(s)=>s.replace("      - "+bootstrap+"\n","")],
 ["reordered dependencies",(s)=>s.replace("          npm run build --workspace @carepoint/identity\n          npm run build --workspace @carepoint/security","          npm run build --workspace @carepoint/security\n          npm run build --workspace @carepoint/identity")],
 ["removed contracts",(s)=>s.replace("          npm run build --workspace @carepoint/contracts\n","")],
 ["removed identity",(s)=>s.replace("          npm run build --workspace @carepoint/identity\n","")],
 ["removed security",(s)=>s.replace("          npm run build --workspace @carepoint/security\n","")],
 ["ignored errors",(s)=>s.replace(bootstrap,bootstrap+"\n        continue-on-error: true")],
 ["disabled step",(s)=>s.replace(bootstrap,bootstrap+"\n        if: false")],
 ["ignored shell failure",(s)=>s.replace("npm run build --workspace @carepoint/security","npm run build --workspace @carepoint/security || true")],
 ["removed aggregate build",(s)=>s.replace("      - run: npm run build\n      - name: Verify complete API contract regression suite","      - name: Verify complete API contract regression suite")],
 ["duplicated prebuild",(s)=>s.replace("      - "+bootstrap+"\n","      - "+bootstrap+"\n      - "+bootstrap+"\n")],
]) {
  test("reject "+name+" in Node CI",()=>{
    verify(workflow);
    const mutated=edit(workflow);
    assert.notEqual(mutated,workflow);
    assert.throws(()=>verify(mutated));
  });
}
