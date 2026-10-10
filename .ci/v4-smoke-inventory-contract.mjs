import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=path.join(root,'services/api/scripts');
const doc=JSON.parse(readFileSync(path.join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
const totals={
 SOURCE_ISOLATED_PASS:115,
 COMPILED_PASS:113,
 HOST_GIT_PASS:1,
 INTEGRATION_PENDING:44
};
function fail(message){throw new Error(message)}
if(doc.schema!=='carepoint-v4.smoke-coverage-inventory/v1'||doc.smokeScriptsTotal!==273)fail('Unrecognized smoke inventory');
const expectedFiles=readdirSync(dir).filter(x=>x.endsWith('-smoke.mjs')).sort();
const observedNames=doc.scripts.map(x=>x.file);
if(JSON.stringify(observedNames)!==JSON.stringify(expectedFiles))fail('Smoke script inventory has changed; classify new/removed tests');
const counts=Object.fromEntries(Object.keys(totals).map(k=>[k,0]));
for(const item of doc.scripts){
 if(!Object.hasOwn(totals,item.status))fail(item.file+': invalid status');
 if(!/^[a-z0-9][a-z0-9.-]*-smoke\.mjs$/.test(item.file))fail('Unsafe smoke filename');
 const checksum=createHash('sha256').update(readFileSync(path.join(dir,item.file))).digest('hex');
 if(checksum!==item.sha256)fail(item.file+': code changed since evidence; rerun and recatalog before accepting');
 counts[item.status]++;
}
for(const [key,n] of Object.entries(totals)){
 if(counts[key]!==n||doc.statusTotals[key]!==n)fail(key+': incorrect classified count');
}
const args=process.argv.slice(2);
if(args.length!==1||!['--self-test','--run-source','--run-compiled','--run-host-git'].includes(args[0]))
 fail('Expected one of --self-test, --run-source, --run-compiled, --run-host-git');
if(args[0]==='--self-test'){
 console.log('CarePoint V4 smoke inventory PASS: 273 categorized, 115 source, 113 compiled, 1 git-toolchain, 44 pending integration');
 process.exit(0);
}
const pick={'--run-source':'SOURCE_ISOLATED_PASS','--run-compiled':'COMPILED_PASS','--run-host-git':'HOST_GIT_PASS'}[args[0]];
const group=doc.scripts.filter(x=>x.status===pick);
const env={PATH:process.env.PATH||'/usr/bin:/bin',HOME:'/tmp',LANG:'C.UTF-8',TZ:'UTC',CI:'true'};
let failures=0;
for(const item of group){
 const result=spawnSync(process.execPath,[path.join(dir,item.file)],{
  cwd:root,env,encoding:'utf8',timeout:15000,maxBuffer:2*1024*1024
 });
 if(result.status===0&&!result.error)console.log('PASS|'+item.file);
 else {
  failures++;
  const description=result.error?.code||result.status||'ERROR';
  const short=(result.stderr||result.stdout||'').split('\n').find(s=>/Error|Assertion|FAIL/i.test(s))?.slice(0,160)||'no diagnostic';
  console.error('FAIL|'+item.file+'|'+description+'|'+short);
 }
}
console.log('RESULT|'+pick+'|'+(group.length-failures)+'/'+group.length);
if(failures)process.exitCode=2;
