import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import path from 'node:path';

if(process.argv.length!==3||process.argv[2]!=='--self-test')
 throw Error('Usage: node .ci/v4-integration-syntax-contract.mjs --self-test');
const root=fileURLToPath(new URL('../',import.meta.url));
const plan=JSON.parse(readFileSync(path.join(root,'ops/ci/V4_INTEGRATION_EXECUTION_MATRIX.json'),'utf8'));
const inventory=JSON.parse(readFileSync(path.join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
const pending=inventory.scripts.filter(x=>x.status==='INTEGRATION_PENDING');
if(plan.cases?.length!==44||pending.length!==44)throw Error('Integration inventory must contain all 44 pending tests');
let passed=0;
for(const entry of plan.cases){
 const filename=entry.file;
 if(!/^[a-z0-9-]+-smoke\.mjs$/.test(filename))throw Error('Unexpected script path');
 const source=path.join(root,'services/api/scripts',filename);
 const actual=createHash('sha256').update(readFileSync(source)).digest('hex');
 const expected=pending.find(x=>x.file===filename);
 if(!expected||actual!==entry.sha256||actual!==expected.sha256)
  throw Error('Source SHA-256 mismatch for '+filename);
 const r=spawnSync(process.execPath,['--check',source],{
  cwd:root,encoding:'utf8',timeout:12000,maxBuffer:1024*1024,
  env:{PATH:process.env.PATH||'/usr/bin:/bin',HOME:'/tmp',NODE_ENV:'test'}
 });
 if(r.status!==0||r.error)throw Error('Syntax check failed for '+filename+' ('+(r.error?.code||r.status)+')');
 passed++;
}
if(passed!==44)throw Error('Unexpected syntax check count');
console.log('V4_INTEGRATION_SYNTAX_PASS=44/44; SHA-256 pinned; no script executed; no service connections');
