import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=path.join(root,'services/api/scripts');
const m=JSON.parse(readFileSync(path.join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
const plan=JSON.parse(readFileSync(path.join(root,'ops/ci/V4_INTEGRATION_EXECUTION_MATRIX.json'),'utf8'));
const pending=m.scripts.filter(x=>x.status==='INTEGRATION_PENDING');
const planned=plan.cases;
if(plan.schema!=='carepoint-v4.integration-44-execution-plan/v1'||planned.length!==44||pending.length!==44)throw Error('Wrong pending integration count');
if(new Set(planned.map(x=>x.file)).size!==44)throw Error('Duplicate integration script');
const counts={};
for(const a of planned){
 const b=pending.find(x=>x.file===a.file);
 if(!b||b.sha256!==a.sha256||a.status!=='BLOCKED_ISOLATED_API_NOT_READY')throw Error(a.file+' missing, sha differs or unsafe status');
 const hash=createHash('sha256').update(readFileSync(path.join(dir,a.file))).digest('hex');
 if(hash!==a.sha256)throw Error(a.file+' changed; rerun, review and classify');
 if(!/^T[1-5]_/.test(a.tier))throw Error(a.file+' unrecognized tier');
 counts[a.tier]=(counts[a.tier]||0)+1;
}
if(JSON.stringify(Object.keys(counts).sort().map(x=>[x,counts[x]]))!==JSON.stringify(Object.keys(plan.tiers).sort().map(x=>[x,plan.tiers[x]])))throw Error('Tier counts differ');
console.log('V4 integration plan PASS: 44 of 44 scripts, SHA-256 integrity, seven guarded execution tiers; all integration status BLOCKED');
