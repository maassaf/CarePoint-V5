import {mkdtempSync,writeFileSync,appendFileSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

if(process.argv.length!==3||process.argv[2]!=='--self-test')
 throw Error('Usage: node .ci/v4-deploy-source-preflight-contract.mjs --self-test');
const repo=fileURLToPath(new URL('../',import.meta.url));
const helper=join(repo,'ops/test-v4/scripts/verify-source-tree.sh');
const deploy=readFileSync(join(repo,'ops/test-v4/scripts/deploy.sh'),'utf8');
const dollar=String.fromCharCode(36);
const call='"'+dollar+'ROOT_DIR/ops/test-v4/scripts/verify-source-tree.sh" "'+dollar+'CAREPOINT_V4_SOURCE_DIR"';
const callIndex=deploy.indexOf(call);
const buildIndex=deploy.indexOf('compose --profile rich-test-data build');
if(callIndex<0||buildIndex<0||callIndex>buildIndex)throw Error('Deployment must enforce checkout provenance BEFORE images are built');
if(!deploy.includes('"'+dollar+'{V4_EXPECTED_SOURCE_SHA:-}"'))throw Error('Deployment must forward mandatory pinned commit');
function invoke(command,args,cwd){
 const v=spawnSync(command,args,{cwd,encoding:'utf8',timeout:7000,maxBuffer:1024*1024,env:{...process.env,HOME:tmpdir()}});
 if(v.error)throw Error('Could not start isolated '+command+': '+v.error.code);
 return v;
}
function git(cwd,...args){
 const out=invoke('git',args,cwd);
 if(out.status!==0)throw Error('fixture Git command failed: '+args.join(' '));
 return out.stdout.trim();
}
const temp=mkdtempSync(join(tmpdir(),'cpv4-deploy-preflight-'));
try{
 git(temp,'init','-q');
 git(temp,'config','user.name','CarePoint UAT');
 git(temp,'config','user.email','uat@carepoint.test');
 const file=join(temp,'README.md');
 writeFileSync(file,'synthetic test source only\n');
 git(temp,'add','README.md');git(temp,'commit','-qm','synthetic baseline');
 const sha=git(temp,'rev-parse','HEAD');
 const check=(dir,pin)=>invoke('bash',[helper,dir,pin],repo);
 const good=check(temp,sha);
 if(good.status!==0||!good.stdout.includes('V4_DEPLOY_SOURCE_PREFLIGHT=PASS'))
  throw Error('Clean, pinned fixture was rejected');
 let blocked=0;
 for(const [dir,pin] of [[temp,''],[temp,'d'.repeat(40)],[join(temp,'nested'),sha]]){
  if(dir.endsWith('nested'))mkdirSync(dir);
  if(check(dir,pin).status!==0)blocked++;else throw Error('Unsafe repository configuration was allowed');
 }
 appendFileSync(file,'modified\n');
 if(check(temp,sha).status!==0)blocked++;else throw Error('Modified checkout was accepted');
 git(temp,'add','README.md');
 if(check(temp,sha).status!==0)blocked++;else throw Error('Staged checkout was accepted');
 git(temp,'reset','--hard','HEAD');
 writeFileSync(join(temp,'untracked.txt'),'untracked\n');
 if(check(temp,sha).status!==0)blocked++;else throw Error('Untracked source file was accepted');
 rmSync(join(temp,'untracked.txt'));
 const final=check(temp,sha);
 if(final.status!==0)throw Error('Recovered clean checkout was not accepted');
 if(blocked!==6)throw Error('Expected six negative tests, observed '+blocked);
 console.log('V4_DEPLOY_PREFLIGHT=PASS; clean/pinned allow; missing pin, wrong SHA, nested root, modified, staged, and untracked sources rejected; no deployment');
}finally{rmSync(temp,{recursive:true,force:true});}
