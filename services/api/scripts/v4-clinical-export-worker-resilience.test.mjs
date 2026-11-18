import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const file = new URL("../src/modules/patient-clinical-export/patient-clinical-export.service.ts", import.meta.url);
const source = readFileSync(file, "utf8");
const tree = ts.createSourceFile(file.pathname, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const cls = tree.statements.find(node =>
  ts.isClassDeclaration(node) && node.name?.text === "PatientClinicalExportService"
);
assert.ok(cls, "PatientClinicalExportService source missing");
const method = name => cls.members.find(node =>
  ts.isMethodDeclaration(node) && node.name.getText(tree) === name
);
const trigger = method("triggerWorker");
const init = method("onModuleInit");
const create = method("create");
const scan = method("runOnce");
assert.ok(trigger && init && create && scan, "Required lifecycle methods missing");

function createProbe() {
  const methodSource = trigger.getText(tree);
  const tsFixture = [
    "class WorkerProbe {",
    "  public lastWorkerFailureLogAt = 0;",
    "  public logger: { warn: (message: string) => void } = { warn: () => undefined };",
    "  public runOnce(): Promise<void> { return Promise.resolve(); }",
    methodSource,
    "}",
  ].join("\n");
  const compilation = ts.transpileModule(tsFixture,{
    compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
    reportDiagnostics:true,
  });
  assert.equal(compilation.diagnostics?.length ?? 0,0,"Isolated method TypeScript transpilation failed");
  const WorkerProbe = vm.runInNewContext(compilation.outputText + "\nWorkerProbe");
  const probe = new WorkerProbe();
  const logs = [];
  probe.logger = {warn: message => logs.push(String(message))};
  return {probe,logs};
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test("the complete TypeScript module parses without syntax diagnostics",()=>{
  assert.equal(tree.parseDiagnostics.length,0);
});

test("all three fire-and-forget lifecycle entry points call the guarded worker",()=>{
  assert.match(init.getText(tree),/setInterval\(\(\) => this\.triggerWorker\(\)/);
  assert.match(init.getText(tree),/this\.triggerWorker\(\);/);
  assert.match(create.getText(tree),/this\.triggerWorker\(\);/);
  assert.doesNotMatch(init.getText(tree),/void this\.runOnce\(\)/);
  assert.doesNotMatch(create.getText(tree),/void this\.runOnce\(\)/);
});
test("PostgreSQL P1001 rejection is handled without exposing sensitive error text",async()=>{
  const {probe,logs}=createProbe();
  probe.runOnce=()=>Promise.reject(Object.assign(new Error("private connection details"),{code:"P1001"}));
  assert.equal(probe.triggerWorker(),undefined);
  await flush();
  assert.equal(logs.length,1);
  assert.match(logs[0],/P1001/);
  assert.doesNotMatch(logs[0],/private connection details/);
});
test("repeated database failures are rate limited",async()=>{
  const {probe,logs}=createProbe();
  probe.runOnce=()=>Promise.reject({code:"P1001"});
  for(let i=0;i<12;i++)probe.triggerWorker();
  await flush();
  assert.equal(logs.length,1);
  probe.lastWorkerFailureLogAt=Date.now()-61_000;
  probe.triggerWorker();
  await flush();
  assert.equal(logs.length,2);
});
test("a successful retry does not log a failure",async()=>{
  const {probe,logs}=createProbe();
  let count=0;
  probe.runOnce=()=>++count===1?Promise.reject({code:"P1001"}):Promise.resolve();
  probe.triggerWorker();await flush();
  probe.triggerWorker();await flush();
  assert.equal(count,2);
  assert.equal(logs.length,1);
});
test("malicious code values are replaced by a safe generic error",async()=>{
  const {probe,logs}=createProbe();
  probe.runOnce=()=>Promise.reject({code:"P1001\nleaked=not-allowed"});
  probe.triggerWorker();await flush();
  assert.equal(logs.length,1);
  assert.match(logs[0],/UnknownError/);
  assert.doesNotMatch(logs[0],/leaked/);
});
test("null and non-error rejections do not escape",async()=>{
  const {probe,logs}=createProbe();
  probe.runOnce=()=>Promise.reject(null);
  probe.triggerWorker();await flush();
  assert.match(logs[0],/UnknownError/);
});
test("the original worker retains its finally running reset",()=>{
  const text=scan.getText(tree);
  assert.match(text,/finally\s*\{\s*this\.running\s*=\s*false/);
  assert.match(text,/await this\.cleanupExpired\(\)/);
});
test("worker logs only bounded codes and does not emit raw error message",()=>{
  const text=trigger.getText(tree);
  assert.match(text,/lastWorkerFailureLogAt\s*<\s*60_000/);
  assert.match(text,/Clinical export worker scan failed/);
  assert.doesNotMatch(text,/error\.message/);
});
