import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { verifyStagingFlutterBundle } from "./v4-flutter-web-release-evidence.mjs";

const sourceSha="a".repeat(40);
const apiBase="https://api-v4-validation.invalid/api/v1";
function fixture() {
  const root=mkdtempSync(join(tmpdir(),"cpv4-flutter-bundle-contract-"));
  const build=join(root,"apps","patient-mobile","build","web");
  mkdirSync(build,{recursive:true});
  const index=join(build,"index.html"),loader=join(build,"flutter_bootstrap.js"),javascript=join(build,"main.dart.js");
  writeFileSync(index, '<html><meta name="robots" content="noindex,nofollow"><script src="flutter_bootstrap.js" async></script></html>');
  writeFileSync(loader,"var _flutter={loader:true};");
  writeFileSync(javascript, "const API='"+apiBase+"'; const SHA='"+sourceSha+"';");
  return {root,index,loader,javascript};
}
function verify(f) {
  return verifyStagingFlutterBundle({
    app:"patient-mobile",sourceSha,apiBase,root:f.root,
  });
}
function withFixture(task) {
  const f=fixture();
  try {task(f);}
  finally {rmSync(f.root,{recursive:true,force:true});}
}
test("accept exact-SHA synthetic-staging web bundle with complete files",()=>{
  withFixture(f=>assert.deepEqual(verify(f),{
    app:"patient-mobile", sourceSha, apiBase, sourceOnly:false,clinicalUatExecuted:false,
  }));
});
for(const [name,mutate] of [
  ["missing embedded release SHA",f=>writeFileSync(f.javascript,"const API='"+apiBase+"';")],
  ["wrong embedded API base",f=>writeFileSync(f.javascript,"const API='https://wrong.invalid'; const SHA='"+sourceSha+"';")],
  ["missing HTML loader",f=>writeFileSync(f.index,"<html><meta name=robots content=noindex,nofollow></html>")],
  ["search-indexable HTML",f=>writeFileSync(f.index,"<html><script src=flutter_bootstrap.js></script></html>")],
  ["missing main JS",f=>rmSync(f.javascript)],
  ["empty main JS",f=>writeFileSync(f.javascript,"")],
  ["symlinked main JS",f=>{rmSync(f.javascript);symlinkSync(f.loader,f.javascript);}],
  ["broken loader",f=>writeFileSync(f.loader,"<empty>")],
]) {
  test("reject "+name,()=>{
    withFixture(f=>{mutate(f);assert.throws(()=>verify(f));});
  });
}
for(const [name,fields] of [
  ["unsupported app",{app:"unknown-mobile"}],
  ["short SHA",{sourceSha:"abc"}],
  ["wrong SHA",{sourceSha:"b".repeat(40)}],
  ["unverified host",{apiBase:"https://wrong.invalid/api/v1"}],
  ["HTTP gateway",{apiBase:"http://api-v4-validation.invalid/api/v1"}],
  ["local gateway",{apiBase:"https://127.0.0.1/api/v1"}],
  ["no API base",{apiBase:""}],
]) {
  test("reject "+name+" configuration",()=>{
    withFixture(f=>assert.throws(()=>verifyStagingFlutterBundle({
      app:"patient-mobile",sourceSha,apiBase,root:f.root,...fields,
    })));
  });
}

const workflow=readFileSync(new URL("../.github/workflows/v4-test.yml",import.meta.url),"utf8").replaceAll("\r\n","\n");
const stepName="Validate exact-SHA Flutter staging bundle";
const exact=[
 "name: "+stepName,
 "        working-directory: .",
 "        run: node .ci/v4-flutter-web-release-evidence.mjs ${{ matrix.app }}",
].join("\n");
function verifyWorkflow(yaml) {
  const job=yaml.match(/^  flutter-web:\n([\s\S]*?)(?=^  [\w-]+:|$(?![\s\S]))/m)?.[1];
  assert.ok(job,"Flutter CI matrix mandatory");
  assert.doesNotMatch(job,/^    (?:if|continue-on-error):/m);
  assert.match(job, /^      max-parallel: 1$/m,
    "bounded VPS runner cannot compile four mobile apps concurrently");
  for(const app of ["patient-mobile","doctor-mobile","provider-mobile","transport-provider-mobile"]) {
    assert.ok(job.includes("          - "+app+"\n"),"cannot omit "+app);
  }
  const steps=job.split(/^      - /m).slice(1);
  const pos=steps.flatMap((s,i)=>s.startsWith("name: "+stepName+"\n")?[i]:[]);
  assert.equal(pos.length,1,"exactly one mandatory bundle evidence step");
  const i=pos[0];
  assert.equal(steps[i].trim(),exact,"cannot suppress or bypass bundle metadata proof");
  assert.match(steps[i-1]??"",/^name: Build V4 staging web app\n/);
  assert.match(steps[i-1]??"",/flutter build web --release/);
  assert.doesNotMatch(steps[i-1],/--no-wasm-dry-run/,"CI retains WebAssembly diagnostic");
  assert.match(steps[i-1],/CAREPOINT_RELEASE_SHA=\$\{\{ env\.CAREPOINT_V4_SOURCE_SHA \}\}/);
}
test("CI requires exact-SHA bundle validation after default Flutter build",()=>verifyWorkflow(workflow));
for(const [name,mutate] of [
 ["missing evidence",(s)=>s.replace("      - "+exact+"\n","")],
 ["unbounded mobile matrix",(s)=>s.replace("      max-parallel: 1\n","")],
 ["excessive mobile concurrency",(s)=>s.replace("      max-parallel: 1","      max-parallel: 4")],
 ["disabled evidence",(s)=>s.replace(exact,exact+"\n        if: false")],
 ["ignored evidence",(s)=>s.replace(exact,exact+"\n        continue-on-error: true")],
 ["command bypass",(s)=>s.replace("node .ci/v4-flutter-web-release-evidence.mjs ${{ matrix.app }}","echo bypass")],
 ["shell bypass",(s)=>s.replace("node .ci/v4-flutter-web-release-evidence.mjs ${{ matrix.app }}","node .ci/v4-flutter-web-release-evidence.mjs ${{ matrix.app }} || true")],
 ["patient missing",(s)=>s.replace("          - patient-mobile\n","")],
 ["removed release SHA",(s)=>s.replace("--dart-define=CAREPOINT_RELEASE_SHA=${{ env.CAREPOINT_V4_SOURCE_SHA }}","")],
 ["disabled WASM dry run",(s)=>s.replace("flutter build web --release","flutter build web --release --no-wasm-dry-run")],
 ["duplicate evidence",(s)=>s.replace("      - "+exact,"      - "+exact+"\n      - "+exact)],
]) {
  test("reject "+name+" Flutter bundle CI bypass",()=>{
    verifyWorkflow(workflow);
    const mutated=mutate(workflow);
    assert.notEqual(mutated,workflow);
    assert.throws(()=>verifyWorkflow(mutated));
  });
}
