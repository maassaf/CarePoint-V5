import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(readFileSync(join(root,'ops/ci/V4_SMOKE_COVERAGE.json'),'utf8'));
const pending=manifest.scripts.filter(x=>x.status==='INTEGRATION_PENDING');
function requireOk(ok,message){if(!ok)throw new Error(message)}
function isolated(env){
 requireOk(env.CAREPOINT_V4_INTEGRATION_CONFIRM==='isolated','Explicit integration isolation consent required');
 const fields=[
  ['CAREPOINT_API_URL','http:','cpv4-uat-api','4200','/api/v1'],
  ['CAREPOINT_ADMIN_URL','http:','cpv4-uat-admin','3200','/'],
  ['DATABASE_URL','postgresql:','cpv4-uat-db','5432','/carepoint_ua'],
  ['REDIS_URL','redis:','cpv4-uat-redis','6379','/0']
 ];
 for(const [name,protocol,host,port,path] of fields){
  requireOk(typeof env[name]==='string'&&env[name].length>0,name+' missing');
  const url=new URL(env[name]);
  requireOk(url.protocol===protocol&&url.hostname===host&&url.port===port&&url.pathname===path,name+' not routed to isolated UAT network');
 }
 requireOk(env.NODE_ENV==='test','Test process NODE_ENV must be test');
 for(const k of ['PAYMENT_GATEWAY_PROVIDER','INSURANCE_GATEWAY_PROVIDER','CLAIMS_GATEWAY_PROVIDER','NOTIFICATION_GATEWAY_PROVIDER','TELEHEALTH_PROVIDER','DOCUMENT_SCAN_PROVIDER','DICOMWEB_PROVIDER']){
  requireOk(env[k]==='mock',k+' must be mock');
 }
 requireOk(!env.TWILIO_AUTH_TOKEN&&!env.SMTP_PASSWORD&&!env.SENDGRID_API_KEY,'External provider credentials forbidden');
 return true;
}
requireOk(pending.length===44,'Outstanding integration inventory no longer equals 44');
requireOk(manifest.smokeScriptsTotal===273,'Source inventory count changed');
for(const p of pending)requireOk(existsSync(resolve(root,'services/api/scripts',p.file)),'Missing test '+p.file);
const mode=process.argv.slice(2);
requireOk(mode.length===1&&['--self-test','--check'].includes(mode[0]),'Use --self-test or --check');
if(mode[0]==='--self-test'){
 const good={
  CAREPOINT_V4_INTEGRATION_CONFIRM:'isolated',CAREPOINT_API_URL:'http://cpv4-uat-api:4200/api/v1',
  CAREPOINT_ADMIN_URL:'http://cpv4-uat-admin:3200/',
  DATABASE_URL:'postgresql://test:dummy@cpv4-uat-db:5432/carepoint_ua',
  REDIS_URL:'redis://:dummy@cpv4-uat-redis:6379/0',NODE_ENV:'test',
  PAYMENT_GATEWAY_PROVIDER:'mock',INSURANCE_GATEWAY_PROVIDER:'mock',CLAIMS_GATEWAY_PROVIDER:'mock',
  NOTIFICATION_GATEWAY_PROVIDER:'mock',TELEHEALTH_PROVIDER:'mock',DOCUMENT_SCAN_PROVIDER:'mock',DICOMWEB_PROVIDER:'mock'
 };
 requireOk(isolated(good),'Positive preflight failed');
 for(const [k,v] of [['CAREPOINT_API_URL','http://127.0.0.1:4400/api/v1'],['DATABASE_URL','postgresql://test:dummy@carepoint-v4-test-postgres-1:5432/carepoint_v4_test'],['CAREPOINT_V4_INTEGRATION_CONFIRM',''],['NOTIFICATION_GATEWAY_PROVIDER','twilio']]){
  let blocked=false;
  try{isolated({...good,[k]:v})}catch{blocked=true}
  requireOk(blocked,k+' unsafe case not rejected');
 }
 console.log('V4 INTEGRATION FENCE PASS: 44 tests accounted for; live V4 routes, V3, unsafe credentials and external gateways rejected');
}else{
 isolated(process.env);
 console.log('V4 integration preflight PASS: isolated endpoints only, mock providers, 44 pending tests retained');
}
