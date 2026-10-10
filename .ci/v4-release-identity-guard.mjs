import {readlinkSync} from 'node:fs';
import {basename} from 'node:path';

const arg=process.argv.slice(2);
if(arg.length!==1||!['--self-test','--check'].includes(arg[0])){
 throw new Error('Usage: node .ci/v4-release-identity-guard.mjs --self-test | --check');
}
const shaRx=/^[a-f0-9]{40}$/;
function verify(expected,health,ready){
 if(!shaRx.test(expected))throw Error('Deployed source SHA is not a 40-digit Git commit');
 if(health?.status!=='ok'||ready?.status!=='ready')throw Error('API not healthy and ready');
 if(ready?.dependencies?.postgres!==true||ready?.dependencies?.redis!==true)throw Error('API dependencies not ready');
 const reported=health?.release?.sha;
 if(!shaRx.test(reported||''))throw Error('API release SHA missing or invalid');
 if(ready?.release?.sha!==reported)throw Error('API health/ready report different release SHAs');
 if(reported!==expected)throw Error('RELEASE_METADATA_MISMATCH expected='+expected.slice(0,12)+' reported='+reported.slice(0,12));
 return true;
}
if(arg[0]==='--self-test'){
 const a='a'.repeat(40), b='b'.repeat(40);
 const good={status:'ok',release:{sha:a}};
 const ready={status:'ready',release:{sha:a},dependencies:{postgres:true,redis:true}};
 if(!verify(a,good,ready))throw Error('Positive control failed');
 let negative=0;
 for(const f of [
  ()=>verify(a,{...good,release:{sha:b}},ready),
  ()=>verify(a,good,{...ready,dependencies:{postgres:false,redis:true}}),
  ()=>verify(a,good,{...ready,release:{sha:b}}),
  ()=>verify('d312f4da',good,ready)
 ]){
  try{f()}catch{negative++}
 }
 if(negative!==4)throw Error('Not all unsafe release identities were rejected');
 console.log('V4 RELEASE IDENTITY CONTRACT PASS: matching release accepted; mismatch, dependency failure and invalid SHA rejected');
}else{
 const target=basename(readlinkSync('/opt/carepoint-v4/current'));
 if(!shaRx.test(target))throw Error('Active V4 release symlink does not resolve to a SHA-named release');
 async function query(path){
  const resp=await fetch('http://127.0.0.1:4400'+path,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(resp.status!==200)throw Error('V4 API '+path+' returned HTTP '+resp.status);
  return resp.json();
 }
 const [health,ready]=await Promise.all([query('/api/v1/health'),query('/api/v1/health/ready')]);
 verify(target,health,ready);
 console.log('V4 RELEASE IDENTITY PASS '+target.slice(0,12));
}
