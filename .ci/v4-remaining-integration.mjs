import {readFileSync,writeFileSync,mkdirSync,appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {compositePhases} from './v4-composite-results.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const groups={
 admin:['admin-b2','admin-b3','admin-b4','admin-b5'],
 documents:['slice51','release1-web05-clinical-workspace'],
 application:['doctor-d1','doctor-d2','patient-p1'],
 fhir:['slice10','slice103','slice104','slice105','slice106','slice107','slice108','slice109','slice1010','slice1011','slice1012','slice1013'],
 retention:['release1-data-governance-lifecycle'],
};
const scripts=Object.values(groups).flat().map(n=>n+'-smoke.mjs');
const shaRx=/^[a-f0-9]{40}$/;
function check(ok,message){if(!ok)throw Error(message);}
function profile(env){
 check(env.CI==='true'&&env.GITHUB_ACTIONS==='true','CI execution required');
 check(env.GITHUB_REPOSITORY==='netctc/CarePoint-V4','Unexpected repository');
 check(['refs/heads/ci/v4-remaining-integration-20261014','refs/heads/v4/development'].includes(env.GITHUB_REF),'Unapproved CI ref');
 check(env.NODE_ENV==='test'&&env.CAREPOINT_V4_INTEGRATION_CONFIRM==='CI_DISPOSABLE_REMAINING_22','Disposable integration confirmation required');
 check(shaRx.test(env.CAREPOINT_EXPECTED_SOURCE_SHA||'')&&env.CAREPOINT_RELEASE_SHA===env.CAREPOINT_EXPECTED_SOURCE_SHA,'Source identity mismatch');
 check(env.CAREPOINT_API_URL==='http://127.0.0.1:4000/api/v1','API must be inside CI job');
 check(env.CAREPOINT_ADMIN_URL==='http://localhost:3000','Admin must be inside CI job');
 check(env.SMART_FHIR_BASE_URL===env.CAREPOINT_API_URL+'/fhir/R4','FHIR must be inside CI job');
 const db=new URL(env.DATABASE_URL||'');
 check(db.protocol==='postgresql:'&&db.hostname==='postgres'&&db.port==='5432'&&db.pathname==='/carepoint_v4_integration_remaining'&&db.search==='?schema=public','Disposable PostgreSQL service required');
 check(env.REDIS_URL==='redis://redis:6379/0','Disposable Redis service required');
 for(const k of ['PAYMENT_GATEWAY_PROVIDER','INSURANCE_GATEWAY_PROVIDER','CLAIMS_GATEWAY_PROVIDER','NOTIFICATION_GATEWAY_PROVIDER','TELEHEALTH_PROVIDER','DOCUMENT_SCAN_PROVIDER'])check(env[k]==='mock',k+' must be mock');
 check(['mock','dicomweb'].includes(env.DICOMWEB_PROVIDER),'Unsupported DICOM profile');
 check(env.DICOMWEB_BASE_URL==='https://pacs.carepoint.test/dicomweb/','Only reserved synthetic DICOM references allowed');
 for(const k of ['TWILIO_AUTH_TOKEN','SMTP_PASSWORD','SENDGRID_API_KEY','STRIPE_SECRET_KEY'])check(!env[k],'External provider credentials forbidden');
 check(env.CAREPOINT_SCHEDULED_FINANCIAL_GATE_ENABLED==='false','Scheduled financial gate must stay OFF in this legacy suite');
 check(scripts.length===22&&new Set(scripts).size===22,'Integration inventory changed');
}
function catalog(){
 const manifest=JSON.parse(readFileSync(join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
 const entries=new Map(manifest.scripts.map(x=>[x.file,x]));
 return new Map(scripts.map(name=>{
  const entry=entries.get(name);check(entry?.status==='INTEGRATION_PENDING','Unexpected historical classification: '+name);
  const path=join(root,'services/api/scripts',name);
  const hash=createHash('sha256').update(readFileSync(path)).digest('hex');
  check(hash===entry.sha256,'Unrecorded source drift: '+name);
  return [name,{path,hash}];
 }));
}
async function ready(){
 const r=await fetch(process.env.CAREPOINT_API_URL+'/health/ready',{redirect:'error',signal:AbortSignal.timeout(10000)});
 check(r.status===200,'CI API not ready');const d=await r.json();
 check(d.status==='ready'&&d.dependencies?.postgres===true&&d.dependencies?.redis===true,'CI dependencies not ready');
 check(d.release?.sha===process.env.CAREPOINT_EXPECTED_SOURCE_SHA,'Running API source differs from checkout');
}
async function resetRateLimits(){
 // Clear only rate buckets between cases, never during a security assertion.
 // profile() has already required the disposable Redis service and DB zero.
 const {default:Redis}=await import('ioredis');
 const redis=new Redis(process.env.REDIS_URL,{lazyConnect:true,enableOfflineQueue:false,maxRetriesPerRequest:1});
 try{
  await redis.connect();let cursor='0';
  do{const result=await redis.scan(cursor,'MATCH','carepoint:rl:*','COUNT',100);cursor=result[0];if(result[1].length)await redis.del(...result[1]);}while(cursor!=='0');
 }finally{await redis.quit().catch(()=>undefined);}
}
const arg=process.argv[2];
try{
 profile(process.env);
 if(arg==='--check')console.log('Remaining integration isolation PASS');
 else{
  check(['--admin','--documents','--application','--fhir','--retention','--summarize'].includes(arg),'Use --check, --admin, --documents, --application, --fhir, --retention or --summarize');
  const head=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
  check(head.status===0&&head.stdout.trim()===process.env.CAREPOINT_EXPECTED_SOURCE_SHA,'Checkout provenance mismatch');
  check(spawnSync('git',['diff','--quiet','HEAD','--','services/api/scripts','.ci','.github/workflows','ops/ci','package-lock.json'],{cwd:root}).status===0,'Tracked validation source changed during job');
  const entries=catalog();const output=join(root,'ci-results/remaining');mkdirSync(output,{recursive:true,mode:0o700});
  if(arg==='--summarize'){
   const cases=[];
   for(const group of Object.keys(groups)){
    const report=JSON.parse(readFileSync(join(output,group+'.json'),'utf8'));
    check(report.sourceSha===process.env.CAREPOINT_EXPECTED_SOURCE_SHA,'Report source mismatch');
    check(JSON.stringify(report.cases.map(x=>x.script))===JSON.stringify(groups[group].map(n=>n+'-smoke.mjs')),'Missing or reordered test cases');
    for(const item of report.cases)check(item.sha256===entries.get(item.script).hash,'Report script hash mismatch');
    cases.push(...report.cases);
   }
   const result={sourceSha:process.env.CAREPOINT_EXPECTED_SOURCE_SHA,total:cases.length,passed:cases.filter(x=>x.status==='PASS').length,cases};
   writeFileSync(join(output,'report.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600});
   console.log('REMAINING INTEGRATION RESULT '+result.passed+'/22 SHA '+result.sourceSha);
   if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Remaining integrations\n\nSource: `'+result.sourceSha+'`\n\nPassed: '+result.passed+'/22\n\n| Script | Result |\n|---|---|\n'+cases.map(x=>'| '+x.script+' | '+x.status+' |').join('\n')+'\n');
   check(result.total===22&&result.passed===22,'Remaining integrations failed; retain report, do not promote');
  }else{
   const group=arg.slice(2);
   check(process.env.DICOMWEB_PROVIDER===(group==='fhir'?'dicomweb':'mock'),'Wrong DICOM profile for group');
   await ready();const cases=[];
   if(group==='admin'){
    const name='admin-b1-smoke.mjs';const path=join(root,'services/api/scripts',name);
    const manifest=JSON.parse(readFileSync(join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
    check(createHash('sha256').update(readFileSync(path)).digest('hex')===manifest.scripts.find(x=>x.file===name)?.sha256,'Composite source drift');
    const source=readFileSync(path,'utf8');
    for(const item of groups.admin)check(source.includes('await import("./'+item+'-smoke.mjs");'),'Missing native Admin composite import');
    await resetRateLimits();const start=Date.now();
    const r=spawnSync(process.execPath,[path],{cwd:root,env:process.env,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024});
    writeFileSync(join(output,'admin-composite.private.log'),(r.stdout||'')+'\n'+(r.stderr||''),{mode:0o600});
    const phases=compositePhases(r.stdout||'');
    const complete=JSON.stringify(phases)===JSON.stringify(['B1','B2','B3','B4','B5']);
    for(const name of groups.admin){
     const script=name+'-smoke.mjs';const item={script,sha256:entries.get(script).hash,invocation:'admin-b1-smoke.mjs',status:r.status===0&&!r.error&&complete?'PASS':'FAIL',exitCode:r.status,signal:r.signal??null,errorCode:r.error?.code??null,elapsedMs:Date.now()-start};
     cases.push(item);console.log(item.status+' '+script+' via native Admin composite');
    }
   }else for(const name of groups[group]){
    const script=name+'-smoke.mjs';const entry=entries.get(script);const start=Date.now();
    await resetRateLimits();
    const r=spawnSync(process.execPath,[entry.path],{cwd:root,env:process.env,encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024});
    // Raw output may contain synthetic tokens/identifiers: keep it local to the disposable job, never upload it.
    writeFileSync(join(output,name+'.private.log'),(r.stdout||'')+'\n'+(r.stderr||''),{mode:0o600});
    const item={script,sha256:entry.hash,status:r.status===0&&!r.error?'PASS':'FAIL',exitCode:r.status,signal:r.signal??null,errorCode:r.error?.code??null,elapsedMs:Date.now()-start};
    cases.push(item);console.log(item.status+' '+script+' exit='+item.exitCode+' error='+item.errorCode);
   }
   writeFileSync(join(output,group+'.json'),JSON.stringify({sourceSha:process.env.CAREPOINT_EXPECTED_SOURCE_SHA,cases},null,2)+'\n',{mode:0o600});
   check(cases.every(x=>x.status==='PASS'),group+' integration cases failed');
  }
 }
}catch(e){console.error('Remaining integration gate: '+e.message);process.exitCode=1;}
