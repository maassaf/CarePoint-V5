import {writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const matrix={
 V3:{api:4300,admin:3300,patient:8380,doctor:8381,provider:8382,transport:8383},
 V4:{api:4400,admin:3400,patient:8480,doctor:8481,provider:8482,transport:8483}
};
const protectedPaths=[
 '/api/v1/admin/transport/companies',
 '/api/v1/admin/feature-flags',
 '/api/v1/clinical/timeline',
 '/api/v1/patient/clinical-summary-shares',
 '/api/v1/provider/emergency-access',
 '/api/v1/operations/medical-transport',
 '/api/v1/provider/medical-transport/available'
];
const checks=[];
for(const [environment,p] of Object.entries(matrix)){
 for(const path of ['/api/v1/health','/api/v1/health/ready']) checks.push({environment,group:'health',url:'http://127.0.0.1:'+p.api+path,expected:200});
 for(const role of ['admin','patient','doctor','provider','transport']) checks.push({environment,group:'portal',url:'http://127.0.0.1:'+p[role]+'/',expected:role==='admin'?307:200,expectedLocation:role==='admin'?'/login?next=%2F':null});
 for(const path of protectedPaths) checks.push({environment,group:'anonymous-denial',url:'http://127.0.0.1:'+p.api+path,expected:401});
}
for(const host of ['apiv4','adminv4','patientv4','doctorv4','providerv4','transportproviderv4']){
 const path=host==='apiv4'?'/api/v1/health':'/';
 checks.push({environment:'V4',group:'tls',url:'https://'+host+'.167.86.92.207.nip.io'+path,expected:host==='adminv4'?307:200,expectedLocation:host==='adminv4'?'/login?next=%2F':null});
}
checks.push({environment:'V4',group:'tls',url:'https://apiv4.167.86.92.207.nip.io/api/v1/health/ready',expected:200});
const fail=m=>{throw new Error(m)};
function selfTest(){
 if(checks.length!==35||new Set(checks.map(x=>x.url)).size!==35)fail('Plan must contain exactly 35 unique GET routes');
 if(checks.filter(x=>x.expected===307&&x.expectedLocation==='/login?next=%2F').length!==3)fail('Expected three Admin login redirects');
 for(const [g,n] of [['health',4],['portal',10],['anonymous-denial',14],['tls',7]])
  if(checks.filter(x=>x.group===g).length!==n)fail('Wrong '+g+' route count');
 if(checks.some(x=>!x.url.startsWith('http://127.0.0.1:')&&!x.url.startsWith('https://')))fail('Non-allowlisted URL');
 console.log('READ_ONLY_PLAN=35_CHECKS_VALIDATED');
}
const args=process.argv.slice(2);
if(args.length===1&&args[0]==='--self-test'){selfTest();process.exit(0)}
if(args.length!==2||args[0]!=='--evidence')fail('Usage: --evidence /opt/carepoint-v4/uat-ledger/evidence/NEW.json');
const out=resolve(args[1]);
if(!out.startsWith('/opt/carepoint-v4/uat-ledger/evidence/')||!out.endsWith('.json'))fail('Unexpected evidence path');
selfTest();
const result=[];
for(const c of checks){
 let observed=null,error=null,location=null;
 try{
  const response=await fetch(c.url,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(9000),headers:{Accept:'application/json,text/html'}});
  observed=response.status;
  location=response.headers.get('location');
  await response.body?.cancel();
 }catch(e){error=e.name||'REQUEST_FAILURE'}
 const pass=observed===c.expected&&(c.expectedLocation==null||location===c.expectedLocation);
 result.push({environment:c.environment,group:c.group,host:new URL(c.url).host,path:new URL(c.url).pathname,expected:c.expected,expectedLocation:c.expectedLocation??null,observed,location:location===c.expectedLocation?location:(location?'UNEXPECTED':'ABSENT'),error,pass});
 console.log((pass?'PASS':'FAIL')+'|'+c.environment+'|'+c.group+'|'+(observed??error));
}
const passed=result.filter(x=>x.pass).length;
const report={schema:'carepoint-v4.readonly-live-smoke/v1',ranAtUtc:new Date().toISOString(),method:'GET',authenticated:false,clinicalDataRead:false,clinicalDataWrite:false,passed,total:result.length,checks:result,note:'Not a replacement for authenticated UAT.'};
writeFileSync(out,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
console.log('RESULT='+passed+'/'+result.length+' EVIDENCE='+out);
if(passed!==result.length)process.exitCode=2;
