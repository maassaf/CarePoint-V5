// ART-01 real Linux filesystem tests using isolated temp directories.
// The actual TypeScript storage class is transpiled and run with its hardcoded
// local root substituted only in the test harness; no live /tmp transport root touched.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as fsp from "node:fs/promises";
import { constants } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
const require=createRequire(import.meta.url);
const ts=require(process.env.TYPESCRIPT_PATH || "typescript");
const src=readFileSync(new URL("../src/modules/transport/transport-report-artifact-storage.service.ts",import.meta.url),"utf8");
const cls=src.slice(src.indexOf("export class TransportReportArtifactStorageService "));
assert.ok(cls.includes("private localPath"));
class InternalServerErrorException extends Error {}
async function fixture(t,{swapRootAfterOpen=false}={}) {
  const sandbox=await fsp.mkdtemp(join(tmpdir(),"cpv4-art01-"));
  t.after(async()=>fsp.rm(sandbox,{recursive:true,force:true}));
  const root=join(sandbox,"report-root");
  const out=join(sandbox,"outside");
  await fsp.mkdir(out,{mode:0o700});
  const code=`${cls.replaceAll('resolve("/tmp/carepoint-transport-reports")',"ART_ROOT")}\nexports.Storage=TransportReportArtifactStorageService;`;
  const compiled=ts.transpileModule(code,{reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  const failures=(compiled.diagnostics??[]).filter(x=>x.category===ts.DiagnosticCategory.Error);
  assert.equal(failures.length,0,failures.map(x=>ts.flattenDiagnosticMessageText(x.messageText," ")).join("\n"));
  let swapped=false;
  const guardedOpen=async (path,...args)=>{
    const opened=await fsp.open(path,...args);
    if(swapRootAfterOpen && !swapped && path===root){
      swapped=true;
      await fsp.rename(root,root+"-moved");
      await fsp.symlink(out,root);
    }
    return opened;
  };
  const context={
    exports:{}, ART_ROOT:root, InternalServerErrorException,
    process:{env:{NODE_ENV:"test"},getuid:()=>process.getuid()},
    createHash,randomUUID,constants,
    mkdir:fsp.mkdir,readFile:fsp.readFile,writeFile:fsp.writeFile,unlink:fsp.unlink,
    open:guardedOpen,lstat:fsp.lstat,rename:fsp.rename,
    join,resolve,dirname,Date,Promise,Buffer,Set,String,Object,
  };
  const Storage=vm.runInNewContext(compiled.outputText+"\nexports.Storage",context);
  const storage=new Storage();
  const leaf=(key)=>join(root,createHash("sha256").update(key).digest("hex")+".csv");
  return {sandbox,root,out,storage,leaf};
}
test("normal put/read/overwrite/delete uses regular private files",async(t)=>{
 const f=await fixture(t);
 await f.storage.putCsv("report/month-1","alpha");
 assert.equal(await f.storage.getCsv("report/month-1"),"alpha");
 await f.storage.putCsv("report/month-1","beta");
 assert.equal(await f.storage.getCsv("report/month-1"),"beta");
 assert.equal((await fsp.stat(f.leaf("report/month-1"))).mode&0o077,0);
 await f.storage.deleteCsv("report/month-1");
 await assert.rejects(fsp.stat(f.leaf("report/month-1")),{code:"ENOENT"});
});
test("malicious root symlink never allows external write, read, or deletion",async(t)=>{
 const f=await fixture(t);
 const file=join(f.out,"sentinel.csv");
 await fsp.writeFile(file,"SENTINEL_UNTOUCHED");
 await fsp.symlink(f.out,f.root);
 for(const task of [()=>f.storage.putCsv("a","ATTACK"),()=>f.storage.getCsv("a"),()=>f.storage.deleteCsv("a")]) {
   await assert.rejects(task());
 }
 assert.equal(await fsp.readFile(file,"utf8"),"SENTINEL_UNTOUCHED");
 assert.equal((await fsp.readdir(f.out)).length,1);
});
test("malicious leaf symlink never allows external read, write or deletion",async(t)=>{
 const f=await fixture(t);
 await fsp.mkdir(f.root,{mode:0o700});
 const sentinel=join(f.out,"sentinel.csv"), link=f.leaf("incident-1");
 await fsp.writeFile(sentinel,"PRIVATE_SENTINEL");
 await fsp.symlink(sentinel,link);
 for(const task of [()=>f.storage.getCsv("incident-1"),()=>f.storage.putCsv("incident-1","ATTACK"),()=>f.storage.deleteCsv("incident-1")]) {
   await assert.rejects(task());
 }
 assert.equal(await fsp.readFile(sentinel,"utf8"),"PRIVATE_SENTINEL");
 assert.equal((await fsp.lstat(link)).isSymbolicLink(),true);
});
test("hardlinked outside file is rejected for get, put and delete",async(t)=>{
 const f=await fixture(t);
 await fsp.mkdir(f.root,{mode:0o700});
 const sentinel=join(f.out,"sentinel.csv"), link=f.leaf("hardlink-1");
 await fsp.writeFile(sentinel,"PRIVATE_SENTINEL",{mode:0o600});
 await fsp.link(sentinel,link);
 for(const task of [()=>f.storage.getCsv("hardlink-1"),()=>f.storage.putCsv("hardlink-1","ATTACK"),()=>f.storage.deleteCsv("hardlink-1")]) {
   await assert.rejects(task());
 }
 assert.equal(await fsp.readFile(sentinel,"utf8"),"PRIVATE_SENTINEL");
 assert.equal((await fsp.lstat(link)).nlink,2);
});
test("unsafe object keys fail before creating a local artifact",async(t)=>{
 const f=await fixture(t);
 for(const key of ["../outside/sentinel","/../../etc/passwd","@bad", "x".repeat(901)]) {
   await assert.rejects(f.storage.putCsv(key,"ATTACK"));
 }
 assert.equal((await fsp.readdir(f.out)).length,0);
});
test("world-readable preexisting root directory is refused",async(t)=>{
 const f=await fixture(t);
 await fsp.mkdir(f.root,{mode:0o755});
 await assert.rejects(f.storage.putCsv("safe","ATTACK"));
 assert.deepEqual(await fsp.readdir(f.root),[]);
});
test("missing artifact delete is safe and scoped to private root",async(t)=>{
 const f=await fixture(t);
 await f.storage.deleteCsv("does-not-exist");
 await assert.rejects(f.storage.getCsv("does-not-exist"));
});
test("local filesystem path remains in owner-controlled descriptor, cloud path unchanged",()=>{
 assert.match(src,/O_NOFOLLOW/);
 assert.match(src,/\/proc\/self\/fd/);
 assert.match(src,/randomUUID/);
 assert.match(src,/createProductionGcpObjectStorageRuntime/);
 assert.match(src,/createProductionOciObjectStorageRuntime/);
 assert.match(src,/process\.env\.NODE_ENV !== "production"/);
});

test("root swapped to external symlink after directory FD opens cannot redirect a read",async(t)=>{
 const f=await fixture(t,{swapRootAfterOpen:true});
 await fsp.mkdir(f.root,{mode:0o700});
 const key="pinned-read";
 const name=createHash("sha256").update(key).digest("hex")+".csv";
 await fsp.writeFile(f.leaf(key),"CORRECT_PRIVATE_SOURCE",{mode:0o600});
 await fsp.writeFile(join(f.out,name),"EXTERNAL_SENTINEL",{mode:0o600});
 assert.equal(await f.storage.getCsv(key),"CORRECT_PRIVATE_SOURCE");
 assert.equal(await fsp.readFile(join(f.out,name),"utf8"),"EXTERNAL_SENTINEL");
 assert.equal((await fsp.lstat(f.root)).isSymbolicLink(),true);
});
test("root swapped to external symlink after directory FD opens cannot redirect a write",async(t)=>{
 const f=await fixture(t,{swapRootAfterOpen:true});
 await fsp.mkdir(f.root,{mode:0o700});
 const key="pinned-write";
 const name=createHash("sha256").update(key).digest("hex")+".csv";
 await fsp.writeFile(join(f.out,name),"EXTERNAL_SENTINEL",{mode:0o600});
 await f.storage.putCsv(key,"PRIVATE_NEW_PAYLOAD");
 assert.equal(await fsp.readFile(join(f.out,name),"utf8"),"EXTERNAL_SENTINEL");
 assert.equal(await fsp.readFile(join(f.root+"-moved",name),"utf8"),"PRIVATE_NEW_PAYLOAD");
});
