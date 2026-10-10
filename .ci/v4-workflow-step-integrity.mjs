import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

if(process.argv.length!==3||process.argv[2]!=='--self-test')
 throw Error('Usage: node .ci/v4-workflow-step-integrity.mjs --self-test');
const root=fileURLToPath(new URL('../',import.meta.url));
const workflow=readFileSync(path.join(root,'.github/workflows/forgejo-v4-lightweight-gates.yml'),'utf8');
function inspect(src){
 const seen=new Set();
 const steps=[];
 let current=null;
 for(const line of src.split('\n')){
  const m=line.match(/^      - name: (.+)$/);
  if(m){
   if(seen.has(m[1]))throw Error('Duplicate workflow step name '+m[1]);
   seen.add(m[1]);
   current={name:m[1],keys:new Set(),run:null};
   steps.push(current);
   continue;
  }
  if(!current)continue;
  const prop=line.match(/^        ([A-Za-z_-]+):(?:[ ](.*))?$/);
  if(!prop)continue;
  if(current.keys.has(prop[1]))throw Error('Duplicate step-level YAML key '+prop[1]+' on '+current.name);
  current.keys.add(prop[1]);
  if(prop[1]==='run')current.run=prop[2];
 }
 const expected=[
 ['Syntax-check all 44 pending integration scripts without running them','node .ci/v4-integration-syntax-contract.mjs --self-test'],
 ['Validate 44 integration test matrix and per-script SHA-256','node .ci/v4-integration-matrix-contract.mjs']
 ];
 for(const [name,command] of expected){
  const hits=steps.filter(s=>s.name===name&&s.run===command);
  if(hits.length!==1)throw Error('Missing or altered required CI step '+name);
 }
 return steps.length;
}
const count=inspect(workflow);
const broken=workflow.replace(
 '        run: node .ci/v4-integration-syntax-contract.mjs --self-test',
 '        run: node .ci/v4-integration-syntax-contract.mjs --self-test\n        run: node .ci/v4-integration-matrix-contract.mjs'
);
let rejected=false;
try{inspect(broken)}catch(e){rejected=String(e).includes('Duplicate step-level YAML key run')}
if(!rejected)throw Error('Duplicate YAML step-level run field not rejected');
console.log('V4_WORKFLOW_STEP_INTEGRITY_PASS steps='+count+' duplicate-run negative test rejected');
