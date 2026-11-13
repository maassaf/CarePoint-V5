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
  writeFileSync(loader,'_flutter.buildConfig = {"useLocalCanvasKit":true};');
  const fonts=join(build,"assets","fonts","fallback");
  const canvas=join(build,"canvaskit","chromium");
  mkdirSync(fonts,{recursive:true});
  mkdirSync(canvas,{recursive:true});
  writeFileSync(join(build,"assets","FontManifest.json"),
    JSON.stringify([{family:"Roboto",fonts:[{asset:"fonts/fallback/Roboto-Regular.ttf"}]}]));
  // Synthetic contract fixtures, never real font binaries in the source tree.
  writeFileSync(join(fonts,"Roboto-Regular.ttf"),"synthetic-fixture");
  writeFileSync(join(canvas,"canvaskit.js"),"synthetic-js-fixture");
  writeFileSync(join(canvas,"canvaskit.wasm"),"synthetic-wasm-fixture");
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
  ["CDN loader restored",f=>writeFileSync(f.loader,'_flutter.buildConfig = {"useLocalCanvasKit":false};')],
  ["missing local Roboto",f=>rmSync(join(f.root,"apps","patient-mobile","build","web","assets","fonts","fallback","Roboto-Regular.ttf"))],
  ["Roboto fallback declaration removed",f=>writeFileSync(join(f.root,"apps","patient-mobile","build","web","assets","FontManifest.json"),"[]")],
  ["missing local CanvasKit",f=>rmSync(join(f.root,"apps","patient-mobile","build","web","canvaskit","chromium","canvaskit.wasm"))],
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
  assert.match(steps[i-1]??"",/--no-web-resources-cdn/,"offline V4 web builds must not depend on external static CDNs");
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
 ["CDN unexpectedly enabled",(s)=>s.replace("flutter build web --release --no-web-resources-cdn","flutter build web --release")],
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

const dockerfile = readFileSync(new URL("../ops/test-v4/Dockerfile.flutter-web",import.meta.url),"utf8");
function assertOfflineDockerBuild(contents) {
  assert.match(contents,/flutter build web --release --no-web-resources-cdn/,
    "V4 Docker frontend builds must include bundled local web resources");
}
test("V4 Flutter Docker build embeds local static assets",()=>assertOfflineDockerBuild(dockerfile));
test("reject Docker build accidentally restoring external Flutter CDN",()=>{
  assert.throws(()=>assertOfflineDockerBuild(dockerfile.replace("--no-web-resources-cdn","")));
});

const v4Compose = readFileSync(new URL("../ops/test-v4/compose.yaml",import.meta.url),"utf8");
test("all four V4 mobile web apps use the V4-only offline Dockerfile",()=>{
  const matches=v4Compose.match(/dockerfile: ops\/test-v4\/Dockerfile\.flutter-web/g)||[];
  assert.equal(matches.length,4);
  assert.doesNotMatch(v4Compose,/dockerfile: ops\/test-v2\/Dockerfile\.flutter-web/);
});
const legacyDocker = readFileSync(new URL("../ops/test-v2/Dockerfile.flutter-web",import.meta.url),"utf8");
test("legacy V2/V3 shared Flutter Dockerfile remains unchanged",()=>{
  assert.match(legacyDocker,/flutter build web --release/);
  assert.doesNotMatch(legacyDocker,/--no-web-resources-cdn/);
});
